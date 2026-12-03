import { pool } from '../../infrastructure/database/postgres.js';
import { auctionRoundRepository } from './auction-round.repository.js';
import { auctionLotRepository, AuctionLot } from './auction-lot.repository.js';
import { auctionBidderRepository } from './auction-bidder.repository.js';
import { auctionRepository } from './auction.repository.js';
import { allocationRepository } from './allocation.repository.js';
import { AppError } from '../../middleware/app-error.js';
import { env } from '../../config/env.js';
import { publishEvent } from '../../infrastructure/messaging/publisher.js';

const ALLOWED_CREATION_ROUND_STATUSES = ['PENDING', 'IN_PROGRESS'];

export type CreateLotInput = {
  participant_id: string;
  starting_price: number;
};

export class AuctionLotService {
  async createLot(
    auctionId: string,
    roundId: string,
    input: CreateLotInput,
  ): Promise<AuctionLot> {
    const round = await auctionRoundRepository.findById(roundId);
    if (!round || round.auction_id !== auctionId) {
      throw new AppError('ROUND_NOT_FOUND', 404, 'Auction round not found');
    }

    if (!ALLOWED_CREATION_ROUND_STATUSES.includes(round.status)) {
      throw new AppError(
        'INVALID_ROUND_STATUS',
        409,
        'Lots can only be added to a PENDING or IN_PROGRESS round',
      );
    }

    try {
      return await auctionLotRepository.create({
        auctionRoundId: roundId,
        participantId: input.participant_id,
        startingPrice: input.starting_price,
      });
    } catch (error: unknown) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        (error as { code: string }).code === '23505'
      ) {
        throw new AppError(
          'PARTICIPANT_ALREADY_IN_ROUND',
          409,
          'This participant already has a lot in this round',
        );
      }
      throw error;
    }
  }

  async listLots(auctionId: string, roundId: string): Promise<AuctionLot[]> {
    const round = await auctionRoundRepository.findById(roundId);
    if (!round || round.auction_id !== auctionId) {
      throw new AppError('ROUND_NOT_FOUND', 404, 'Auction round not found');
    }

    return auctionLotRepository.findByRoundId(roundId);
  }

  async getLot(auctionId: string, roundId: string, lotId: string): Promise<AuctionLot> {
    const round = await auctionRoundRepository.findById(roundId);
    if (!round || round.auction_id !== auctionId) {
      throw new AppError('ROUND_NOT_FOUND', 404, 'Auction round not found');
    }

    const lot = await auctionLotRepository.findById(lotId);
    if (!lot || lot.auction_round_id !== roundId) {
      throw new AppError('LOT_NOT_FOUND', 404, 'Auction lot not found');
    }

    return lot;
  }

  async openLot(auctionId: string, roundId: string, lotId: string): Promise<AuctionLot> {
    const round = await auctionRoundRepository.findById(roundId);
    if (!round || round.auction_id !== auctionId) {
      throw new AppError('ROUND_NOT_FOUND', 404, 'Auction round not found');
    }

    const lot = await auctionLotRepository.findById(lotId);
    if (!lot || lot.auction_round_id !== roundId) {
      throw new AppError('LOT_NOT_FOUND', 404, 'Auction lot not found');
    }

    if (lot.status !== 'PENDING') {
      throw new AppError(
        'INVALID_LOT_STATUS',
        409,
        'Only a PENDING lot can be opened',
      );
    }

    const liveLotCount = await auctionLotRepository.countLiveLotsByAuctionId(auctionId);
    if (liveLotCount > 0) {
      throw new AppError(
        'LOT_ALREADY_LIVE',
        409,
        'Another lot is already LIVE in this auction',
      );
    }

    const durationMs = env.lotDurationSeconds * 1000;
    const endsAt = new Date(Date.now() + durationMs);

    return auctionLotRepository.updateStatus(lotId, 'LIVE', endsAt);
  }

  async closeLot(auctionId: string, roundId: string, lotId: string): Promise<AuctionLot> {
    const round = await auctionRoundRepository.findById(roundId);
    if (!round || round.auction_id !== auctionId) {
      throw new AppError('ROUND_NOT_FOUND', 404, 'Auction round not found');
    }

    const lot = await auctionLotRepository.findById(lotId);
    if (!lot || lot.auction_round_id !== roundId) {
      throw new AppError('LOT_NOT_FOUND', 404, 'Auction lot not found');
    }

    if (lot.status !== 'LIVE') {
      throw new AppError(
        'INVALID_LOT_STATUS',
        409,
        'Only a LIVE lot can be closed',
      );
    }

    // No bids placed — lot goes UNSOLD
    if (lot.current_bidder_id === null) {
      return auctionLotRepository.updateStatus(lotId, 'UNSOLD');
    }

    // A bid was placed — sell the lot atomically
    const winningBid = lot.current_bid!;
    const winningBidderId = lot.current_bidder_id;

    let soldLot!: AuctionLot;
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      // Lock lot row to prevent concurrent state changes
      const lockedLot = await auctionLotRepository.lockForUpdate(client, lotId);
      if (!lockedLot || lockedLot.status !== 'LIVE') {
        throw new AppError('INVALID_LOT_STATUS', 409, 'Only a LIVE lot can be closed');
      }

      // Lock bidder row to prevent concurrent budget deductions
      await auctionBidderRepository.lockForUpdate(client, winningBidderId);

      // Deduct winning bid from bidder's remaining budget
      await auctionBidderRepository.deductBudget(client, winningBidderId, winningBid);

      // Record the allocation
      await allocationRepository.create(client, {
        auctionId,
        auctionLotId: lotId,
        participantId: lot.participant_id,
        bidderId: winningBidderId,
        allocationType: 'AUCTION',
      });

      // Mark lot as SOLD with winner details
      soldLot = await auctionLotRepository.markSold(
        client,
        lotId,
        winningBid,
        winningBidderId,
      );

      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }

    // Transaction committed — publish event outside the transaction
    const auction = await auctionRepository.findById(auctionId);
    const bidder = await auctionBidderRepository.findById(winningBidderId);
    if (auction && bidder) {
      publishEvent({
        event: 'PlayerAllocated',
        auction_id: auctionId,
        tournament_id: auction.tournament_id,
        participant_id: soldLot.participant_id,
        team_id: bidder.team_id,
        allocation_type: 'AUCTION',
        winning_bid: winningBid,
      });
    }

    return soldLot;
  }
}

export const auctionLotService = new AuctionLotService();
