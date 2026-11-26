import { auctionRepository } from './auction.repository.js';
import { auctionRoundRepository, AuctionRound } from './auction-round.repository.js';
import { AppError } from '../../middleware/app-error.js';

const ALLOWED_CREATION_STATUSES = ['READY', 'IN_PROGRESS'];
const MAX_ROUNDS = 2;

export class AuctionRoundService {
  async createRound(auctionId: string): Promise<AuctionRound> {
    const auction = await auctionRepository.findById(auctionId);
    if (!auction) {
      throw new AppError('AUCTION_NOT_FOUND', 404, 'Auction not found');
    }

    if (!ALLOWED_CREATION_STATUSES.includes(auction.status)) {
      throw new AppError(
        'INVALID_AUCTION_STATUS',
        409,
        `Rounds can only be created when the auction is READY or IN_PROGRESS`,
      );
    }

    const existingCount = await auctionRoundRepository.countByAuctionId(auctionId);
    if (existingCount >= MAX_ROUNDS) {
      throw new AppError(
        'MAXIMUM_ROUNDS_REACHED',
        409,
        `An auction may have at most ${MAX_ROUNDS} rounds`,
      );
    }

    const roundNumber = existingCount + 1;
    return auctionRoundRepository.create(auctionId, roundNumber);
  }

  async listRounds(auctionId: string): Promise<AuctionRound[]> {
    const auction = await auctionRepository.findById(auctionId);
    if (!auction) {
      throw new AppError('AUCTION_NOT_FOUND', 404, 'Auction not found');
    }

    return auctionRoundRepository.findByAuctionId(auctionId);
  }

  async getRound(auctionId: string, roundId: string): Promise<AuctionRound> {
    const auction = await auctionRepository.findById(auctionId);
    if (!auction) {
      throw new AppError('AUCTION_NOT_FOUND', 404, 'Auction not found');
    }

    const round = await auctionRoundRepository.findById(roundId);
    if (!round || round.auction_id !== auctionId) {
      throw new AppError('ROUND_NOT_FOUND', 404, 'Auction round not found');
    }

    return round;
  }
}

export const auctionRoundService = new AuctionRoundService();
