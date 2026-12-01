import { auctionRepository, Auction } from './auction.repository.js';
import { AppError } from '../../middleware/app-error.js';
import { fetchTournament } from './tournament-client.js';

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
}

export const auctionService = new AuctionService();
