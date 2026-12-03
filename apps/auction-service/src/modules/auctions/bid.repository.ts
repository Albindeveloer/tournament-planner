import { PoolClient } from 'pg';
import { pool } from '../../infrastructure/database/postgres.js';

export type Bid = {
  id: string;
  auction_lot_id: string;
  bidder_id: string;
  amount: number;
  created_at: Date;
};

type RawBidRow = Omit<Bid, 'amount'> & { amount: string };

function parseBid(row: RawBidRow): Bid {
  return { ...row, amount: parseFloat(row.amount) };
}

export type CreateBidParams = {
  auctionLotId: string;
  bidderId: string;
  amount: number;
};

export class BidRepository {
  async create(client: PoolClient, params: CreateBidParams): Promise<Bid> {
    const result = await client.query<RawBidRow>(
      `INSERT INTO bids (auction_lot_id, bidder_id, amount)
       VALUES ($1, $2, $3)
       RETURNING *`,
      [params.auctionLotId, params.bidderId, params.amount],
    );
    return parseBid(result.rows[0]!);
  }

  async findByLotId(lotId: string): Promise<Bid[]> {
    const result = await pool.query<RawBidRow>(
      `SELECT * FROM bids WHERE auction_lot_id = $1 ORDER BY created_at ASC`,
      [lotId],
    );
    return result.rows.map(parseBid);
  }
}

export const bidRepository = new BidRepository();
