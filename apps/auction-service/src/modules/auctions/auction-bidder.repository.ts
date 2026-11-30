import { PoolClient } from 'pg';
import { pool } from '../../infrastructure/database/postgres.js';

export type AuctionBidder = {
  id: string;
  auction_id: string;
  team_id: string;
  captain_id: string;
  budget: number;
  budget_remaining: number;
  created_at: Date;
  updated_at: Date;
};

type RawAuctionBidderRow = Omit<AuctionBidder, 'budget' | 'budget_remaining'> & {
  budget: string;
  budget_remaining: string;
};

export type CreateAuctionBidderParams = {
  auctionId: string;
  teamId: string;
  captainId: string;
  budget: number;
};

function parseBidder(row: RawAuctionBidderRow): AuctionBidder {
  return {
    ...row,
    budget: parseFloat(row.budget),
    budget_remaining: parseFloat(row.budget_remaining),
  };
}

export class AuctionBidderRepository {
  async create(params: CreateAuctionBidderParams): Promise<AuctionBidder> {
    const result = await pool.query<RawAuctionBidderRow>(
      `INSERT INTO auction_bidders (auction_id, team_id, captain_id, budget, budget_remaining)
       VALUES ($1, $2, $3, $4, $4)
       RETURNING *`,
      [params.auctionId, params.teamId, params.captainId, params.budget],
    );
    return parseBidder(result.rows[0]!);
  }

  async findByAuctionId(auctionId: string): Promise<AuctionBidder[]> {
    const result = await pool.query<RawAuctionBidderRow>(
      `SELECT * FROM auction_bidders WHERE auction_id = $1 ORDER BY created_at ASC`,
      [auctionId],
    );
    return result.rows.map(parseBidder);
  }

  async findById(id: string): Promise<AuctionBidder | null> {
    const result = await pool.query<RawAuctionBidderRow>(
      `SELECT * FROM auction_bidders WHERE id = $1`,
      [id],
    );
    const row = result.rows[0];
    return row ? parseBidder(row) : null;
  }

  async findByAuctionAndCaptain(
    auctionId: string,
    captainId: string,
  ): Promise<AuctionBidder | null> {
    const result = await pool.query<RawAuctionBidderRow>(
      `SELECT * FROM auction_bidders WHERE auction_id = $1 AND captain_id = $2`,
      [auctionId, captainId],
    );
    const row = result.rows[0];
    return row ? parseBidder(row) : null;
  }

  async lockForUpdate(client: PoolClient, bidderId: string): Promise<AuctionBidder | null> {
    const result = await client.query<RawAuctionBidderRow>(
      `SELECT * FROM auction_bidders WHERE id = $1 FOR UPDATE`,
      [bidderId],
    );
    const row = result.rows[0];
    return row ? parseBidder(row) : null;
  }

  async deductBudget(client: PoolClient, bidderId: string, amount: number): Promise<AuctionBidder> {
    const result = await client.query<RawAuctionBidderRow>(
      `UPDATE auction_bidders
       SET budget_remaining = budget_remaining - $2,
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [bidderId, amount],
    );
    return parseBidder(result.rows[0]!);
  }
}

export const auctionBidderRepository = new AuctionBidderRepository();
