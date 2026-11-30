import { pool } from '../../infrastructure/database/postgres.js';
import { auctionRepository } from './auction.repository.js';
import { auctionBidderRepository } from './auction-bidder.repository.js';
import { auctionLotRepository } from './auction-lot.repository.js';
import { bidRepository, Bid } from './bid.repository.js';
import { AppError } from '../../middleware/app-error.js';

export class BidService {
  async placeBid(
    auctionId: string,
    lotId: string,
    captainId: string,
    amount: number,
  ): Promise<Bid> {
    // Verify lot belongs to this auction (outside transaction — cheap pre-check)
    const lotCheck = await auctionLotRepository.findByIdForAuction(lotId, auctionId);
    if (!lotCheck) {
      throw new AppError('LOT_NOT_FOUND', 404, 'Auction lot not found');
    }

    // Verify the caller is a registered bidder in this auction
    const bidder = await auctionBidderRepository.findByAuctionAndCaptain(auctionId, captainId);
    if (!bidder) {
      throw new AppError('BIDDER_NOT_REGISTERED', 403, 'You are not a registered bidder in this auction');
    }

    // Fetch auction for bid_increment
    const auction = await auctionRepository.findById(auctionId);
    if (!auction) {
      throw new AppError('AUCTION_NOT_FOUND', 404, 'Auction not found');
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      // Lock the lot row to serialize concurrent bids
      const lot = await auctionLotRepository.lockForUpdate(client, lotId);
      if (!lot) {
        throw new AppError('LOT_NOT_FOUND', 404, 'Auction lot not found');
      }

      if (lot.status !== 'LIVE') {
        throw new AppError('LOT_NOT_LIVE', 409, 'Bids can only be placed on a LIVE lot');
      }

      // Minimum valid bid
      const minimum =
        lot.current_bid === null
          ? lot.starting_price
          : lot.current_bid + auction.bid_increment;

      if (amount < minimum) {
        throw new AppError(
          'BID_TOO_LOW',
          409,
          `Bid must be at least ${minimum}`,
        );
      }

      if (bidder.budget_remaining < amount) {
        throw new AppError(
          'INSUFFICIENT_BUDGET',
          409,
          `Insufficient budget: remaining ${bidder.budget_remaining}, bid ${amount}`,
        );
      }

      const bid = await bidRepository.create(client, {
        auctionLotId: lotId,
        bidderId: bidder.id,
        amount,
      });

      await auctionLotRepository.updateCurrentBid(client, lotId, amount, bidder.id);

      await client.query('COMMIT');

      return bid;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
}

export const bidService = new BidService();
