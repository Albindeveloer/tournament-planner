import { pool } from '../../infrastructure/database/postgres.js';
import { auctionRepository, Auction } from './auction.repository.js';
import { auctionLotRepository } from './auction-lot.repository.js';
import { auctionBidderRepository } from './auction-bidder.repository.js';
import { allocationRepository, Allocation } from './allocation.repository.js';
import { AppError } from '../../middleware/app-error.js';
import { fetchTournament } from './tournament-client.js';
import { publishEvent } from '../../infrastructure/messaging/publisher.js';

export type CreateAuctionInput = {
  tournament_id: string;
  bid_increment?: number;
};

export type UpdateAuctionInput = {
  bid_increment?: number;
};

export class AuctionService {
  async createAuction(input: CreateAuctionInput): Promise<Auction> {
    try {
      return await auctionRepository.create({
        tournamentId: input.tournament_id,
        bidIncrement: input.bid_increment ?? 1,
      });
    } catch (error: unknown) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        (error as { code: string }).code === '23505'
      ) {
        throw new AppError(
          'AUCTION_ALREADY_EXISTS',
          409,
          'An auction already exists for this tournament',
        );
      }
      throw error;
    }
  }

  async getAuction(id: string): Promise<Auction> {
    const auction = await auctionRepository.findById(id);
    if (!auction) {
      throw new AppError('AUCTION_NOT_FOUND', 404, 'Auction not found');
    }
    return auction;
  }

  async updateAuction(id: string, input: UpdateAuctionInput): Promise<Auction> {
    const auction = await auctionRepository.findById(id);
    if (!auction) {
      throw new AppError('AUCTION_NOT_FOUND', 404, 'Auction not found');
    }

    if (auction.status !== 'DRAFT') {
      throw new AppError(
        'AUCTION_NOT_MODIFIABLE',
        409,
        'Auction can only be modified while in DRAFT status',
      );
    }

    const updateParams = input.bid_increment !== undefined
      ? { bidIncrement: input.bid_increment }
      : {};

    const updated = await auctionRepository.update(id, updateParams);

    return updated!;
  }

  async startAuction(id: string): Promise<Auction> {
    const auction = await auctionRepository.findById(id);
    if (!auction) {
      throw new AppError('AUCTION_NOT_FOUND', 404, 'Auction not found');
    }

    if (auction.status !== 'READY') {
      throw new AppError(
        'INVALID_STATUS_TRANSITION',
        409,
        `Cannot transition auction from ${auction.status} to IN_PROGRESS`,
      );
    }

    return (await auctionRepository.updateStatus(id, 'IN_PROGRESS'))!;
  }

  async markAuctionReady(id: string): Promise<Auction> {
    const auction = await auctionRepository.findById(id);
    if (!auction) {
      throw new AppError('AUCTION_NOT_FOUND', 404, 'Auction not found');
    }

    if (auction.status !== 'DRAFT') {
      throw new AppError(
        'INVALID_STATUS_TRANSITION',
        409,
        `Cannot transition auction from ${auction.status} to READY`,
      );
    }

    const bidderCount = await auctionRepository.countBidders(id);
    if (bidderCount === 0) {
      throw new AppError(
        'NO_BIDDERS_REGISTERED',
        409,
        'At least one bidder must be registered before the auction can be marked as ready',
      );
    }

    const tournament = await fetchTournament(auction.tournament_id);

    if (tournament.team_formation_mode !== 'AUCTION') {
      throw new AppError(
        'AUCTION_MODE_REQUIRED',
        409,
        'Tournament must use AUCTION team formation mode',
      );
    }

    if (tournament.status !== 'TEAMS_FINALIZED') {
      throw new AppError(
        'TOURNAMENT_NOT_READY',
        409,
        'Tournament must be in TEAMS_FINALIZED status before the auction can be marked as ready',
      );
    }

    return (await auctionRepository.updateStatus(id, 'READY'))!;
  }

  async listAllocations(id: string): Promise<Allocation[]> {
    const auction = await auctionRepository.findById(id);
    if (!auction) {
      throw new AppError('AUCTION_NOT_FOUND', 404, 'Auction not found');
    }
    return allocationRepository.findByAuctionId(id);
  }

  async autoAllocate(id: string): Promise<Allocation[]> {
    const auction = await auctionRepository.findById(id);
    if (!auction) {
      throw new AppError('AUCTION_NOT_FOUND', 404, 'Auction not found');
    }

    if (auction.status !== 'IN_PROGRESS') {
      throw new AppError(
        'INVALID_STATUS_TRANSITION',
        409,
        `Cannot auto-allocate when auction status is ${auction.status}`,
      );
    }

    const unsoldLots = await auctionLotRepository.findUnsoldUnallocatedByAuctionId(id);
    if (unsoldLots.length === 0) {
      return [];
    }

    const bidders = await auctionBidderRepository.findByAuctionId(id);

    // Deterministic order: highest budget_remaining first; team_id UUID as tie-breaker
    const sortedBidders = [...bidders].sort((a, b) => {
      if (b.budget_remaining !== a.budget_remaining) {
        return b.budget_remaining - a.budget_remaining;
      }
      return a.team_id.localeCompare(b.team_id);
    });

    const created: Allocation[] = [];
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      for (let i = 0; i < unsoldLots.length; i++) {
        const lot = unsoldLots[i]!;
        const bidder = sortedBidders[i % sortedBidders.length]!;
        const allocation = await allocationRepository.create(client, {
          auctionId: id,
          auctionLotId: lot.id,
          participantId: lot.participant_id,
          bidderId: bidder.id,
          allocationType: 'AUTO_ALLOCATION',
        });
        created.push(allocation);
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }

    // Transaction committed — publish one event per allocation
    for (let i = 0; i < created.length; i++) {
      const lot = unsoldLots[i]!;
      const bidder = sortedBidders[i % sortedBidders.length]!;
      publishEvent({
        event: 'PlayerAllocated',
        auction_id: id,
        tournament_id: auction.tournament_id,
        participant_id: lot.participant_id,
        team_id: bidder.team_id,
        allocation_type: 'AUTO_ALLOCATION',
        winning_bid: null,
      });
    }

    return created;
  }

  async cancelAuction(id: string): Promise<Auction> {
    const auction = await auctionRepository.findById(id);
    if (!auction) {
      throw new AppError('AUCTION_NOT_FOUND', 404, 'Auction not found');
    }

    if (auction.status === 'COMPLETED' || auction.status === 'CANCELLED') {
      throw new AppError(
        'INVALID_STATUS_TRANSITION',
        409,
        `Cannot cancel auction from ${auction.status}`,
      );
    }

    return (await auctionRepository.updateStatus(id, 'CANCELLED'))!;
  }

  async completeAuction(id: string): Promise<Auction> {
    const auction = await auctionRepository.findById(id);
    if (!auction) {
      throw new AppError('AUCTION_NOT_FOUND', 404, 'Auction not found');
    }

    if (auction.status !== 'IN_PROGRESS') {
      throw new AppError(
        'INVALID_STATUS_TRANSITION',
        409,
        `Cannot complete auction from ${auction.status}`,
      );
    }

    const activeLotCount = await auctionLotRepository.countActiveLotsByAuctionId(id);
    if (activeLotCount > 0) {
      throw new AppError(
        'ACTIVE_LOTS_REMAINING',
        409,
        'Auction cannot be completed while PENDING or LIVE lots remain',
      );
    }

    const completed = (await auctionRepository.updateStatus(id, 'COMPLETED'))!;

    publishEvent({
      event: 'AuctionCompleted',
      auction_id: id,
      tournament_id: auction.tournament_id,
    });

    return completed;
  }
}

export const auctionService = new AuctionService();
