import { pool } from '../../infrastructure/database/postgres.js';

export type AuctionRound = {
  id: string;
  auction_id: string;
  round_number: number;
  status: string;
  created_at: Date;
  updated_at: Date;
};

export class AuctionRoundRepository {
  async create(auctionId: string, roundNumber: number): Promise<AuctionRound> {
    const result = await pool.query<AuctionRound>(
      `INSERT INTO auction_rounds (auction_id, round_number)
       VALUES ($1, $2)
       RETURNING *`,
      [auctionId, roundNumber],
    );
    return result.rows[0]!;
  }

  async findByAuctionId(auctionId: string): Promise<AuctionRound[]> {
    const result = await pool.query<AuctionRound>(
      `SELECT * FROM auction_rounds WHERE auction_id = $1 ORDER BY round_number ASC`,
      [auctionId],
    );
    return result.rows;
  }

  async findById(id: string): Promise<AuctionRound | null> {
    const result = await pool.query<AuctionRound>(
      `SELECT * FROM auction_rounds WHERE id = $1`,
      [id],
    );
    return result.rows[0] ?? null;
  }

  async countByAuctionId(auctionId: string): Promise<number> {
    const result = await pool.query<{ count: string }>(
      `SELECT COUNT(*) AS count FROM auction_rounds WHERE auction_id = $1`,
      [auctionId],
    );
    return parseInt(result.rows[0]!.count, 10);
  }
}

export const auctionRoundRepository = new AuctionRoundRepository();
