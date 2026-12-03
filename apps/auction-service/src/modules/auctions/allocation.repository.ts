import { PoolClient } from 'pg';
import { pool } from '../../infrastructure/database/postgres.js';

export type Allocation = {
  id: string;
  auction_id: string;
  auction_lot_id: string;
  participant_id: string;
  bidder_id: string;
  allocation_type: string;
  created_at: Date;
};

export type CreateAllocationParams = {
  auctionId: string;
  auctionLotId: string;
  participantId: string;
  bidderId: string;
  allocationType: 'AUCTION' | 'AUTO_ALLOCATION';
};

export class AllocationRepository {
  async create(client: PoolClient, params: CreateAllocationParams): Promise<Allocation> {
    const result = await client.query<Allocation>(
      `INSERT INTO allocations (auction_id, auction_lot_id, participant_id, bidder_id, allocation_type)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [
        params.auctionId,
        params.auctionLotId,
        params.participantId,
        params.bidderId,
        params.allocationType,
      ],
    );
    return result.rows[0]!;
  }

  async findByAuctionId(auctionId: string): Promise<Allocation[]> {
    const result = await pool.query<Allocation>(
      `SELECT * FROM allocations WHERE auction_id = $1 ORDER BY created_at ASC`,
      [auctionId],
    );
    return result.rows;
  }
}

export const allocationRepository = new AllocationRepository();
