import { auctionRepository } from './auction.repository.js';
import { auctionBidderRepository, AuctionBidder } from './auction-bidder.repository.js';
import { AppError } from '../../middleware/app-error.js';

export type AddBidderInput = {
  team_id: string;
  captain_id: string;
  budget: number;
};

export class AuctionBidderService {
  async addBidder(auctionId: string, input: AddBidderInput): Promise<AuctionBidder> {
    const auction = await auctionRepository.findById(auctionId);
    if (!auction) {
      throw new AppError('AUCTION_NOT_FOUND', 404, 'Auction not found');
    }

    if (auction.status !== 'DRAFT') {
      throw new AppError(
        'INVALID_AUCTION_STATUS',
        409,
        'Bidders can only be registered while the auction is in DRAFT status',
      );
    }

    try {
      return await auctionBidderRepository.create({
        auctionId,
        teamId: input.team_id,
        captainId: input.captain_id,
        budget: input.budget,
      });
    } catch (error: unknown) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        (error as { code: string }).code === '23505'
      ) {
        throw new AppError(
          'BIDDER_ALREADY_EXISTS',
          409,
          'This team is already registered as a bidder in this auction',
        );
      }
      throw error;
    }
  }

  async listBidders(auctionId: string): Promise<AuctionBidder[]> {
    const auction = await auctionRepository.findById(auctionId);
    if (!auction) {
      throw new AppError('AUCTION_NOT_FOUND', 404, 'Auction not found');
    }

    return auctionBidderRepository.findByAuctionId(auctionId);
  }
}

export const auctionBidderService = new AuctionBidderService();
