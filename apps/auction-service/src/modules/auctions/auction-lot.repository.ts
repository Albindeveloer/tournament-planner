import { PoolClient } from 'pg';
import { pool } from '../../infrastructure/database/postgres.js';

export type AuctionLot = {
  id: string;
  auction_round_id: string;
  participant_id: string;
  starting_price: number;
  current_bid: number | null;
  current_bidder_id: string | null;
  status: string;
  winning_bid: number | null;
  winning_bidder_id: string | null;
  ends_at: Date | null;
  created_at: Date;
  updated_at: Date;
};

type RawAuctionLotRow = Omit<
  AuctionLot,
  'starting_price' | 'current_bid' | 'winning_bid'
> & {
  starting_price: string;
  current_bid: string | null;
  winning_bid: string | null;
};

function parseLot(row: RawAuctionLotRow): AuctionLot {
  return {
    ...row,
    starting_price: parseFloat(row.starting_price),
    current_bid: row.current_bid !== null ? parseFloat(row.current_bid) : null,
    winning_bid: row.winning_bid !== null ? parseFloat(row.winning_bid) : null,
  };
}

export type CreateAuctionLotParams = {
  auctionRoundId: string;
  participantId: string;
  startingPrice: number;
};

export class AuctionLotRepository {
  async create(params: CreateAuctionLotParams): Promise<AuctionLot> {
    const result = await pool.query<RawAuctionLotRow>(
      `INSERT INTO auction_lots (auction_round_id, participant_id, starting_price)
       VALUES ($1, $2, $3)
       RETURNING *`,
      [params.auctionRoundId, params.participantId, params.startingPrice],
    );
    return parseLot(result.rows[0]!);
  }

  async findByRoundId(auctionRoundId: string): Promise<AuctionLot[]> {
    const result = await pool.query<RawAuctionLotRow>(
      `SELECT * FROM auction_lots WHERE auction_round_id = $1 ORDER BY created_at ASC`,
      [auctionRoundId],
    );
    return result.rows.map(parseLot);
  }

  async findById(id: string): Promise<AuctionLot | null> {
    const result = await pool.query<RawAuctionLotRow>(
      `SELECT * FROM auction_lots WHERE id = $1`,
      [id],
    );
    const row = result.rows[0];
    return row ? parseLot(row) : null;
  }

  async countLiveLotsByAuctionId(auctionId: string): Promise<number> {
    const result = await pool.query<{ count: string }>(
      `SELECT COUNT(*) AS count
       FROM auction_lots al
       JOIN auction_rounds ar ON ar.id = al.auction_round_id
       WHERE ar.auction_id = $1
         AND al.status = 'LIVE'`,
      [auctionId],
    );
    return parseInt(result.rows[0]!.count, 10);
  }

  async updateStatus(id: string, status: string, endsAt?: Date): Promise<AuctionLot> {
    const result = await pool.query<RawAuctionLotRow>(
      `UPDATE auction_lots
       SET status = $2,
           ends_at = COALESCE($3, ends_at),
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [id, status, endsAt ?? null],
    );
    return parseLot(result.rows[0]!);
  }

  async findByIdForAuction(lotId: string, auctionId: string): Promise<AuctionLot | null> {
    const result = await pool.query<RawAuctionLotRow>(
      `SELECT al.*
       FROM auction_lots al
       JOIN auction_rounds ar ON ar.id = al.auction_round_id
       WHERE al.id = $1 AND ar.auction_id = $2`,
      [lotId, auctionId],
    );
    const row = result.rows[0];
    return row ? parseLot(row) : null;
  }

  async lockForUpdate(client: PoolClient, lotId: string): Promise<AuctionLot | null> {
    const result = await client.query<RawAuctionLotRow>(
      `SELECT * FROM auction_lots WHERE id = $1 FOR UPDATE`,
      [lotId],
    );
    const row = result.rows[0];
    return row ? parseLot(row) : null;
  }

  async updateCurrentBid(
    client: PoolClient,
    lotId: string,
    amount: number,
    bidderId: string,
  ): Promise<AuctionLot> {
    const result = await client.query<RawAuctionLotRow>(
      `UPDATE auction_lots
       SET current_bid = $2,
           current_bidder_id = $3,
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [lotId, amount, bidderId],
    );
    return parseLot(result.rows[0]!);
  }

  async markSold(
    client: PoolClient,
    lotId: string,
    winningBid: number,
    winningBidderId: string,
  ): Promise<AuctionLot> {
    const result = await client.query<RawAuctionLotRow>(
      `UPDATE auction_lots
       SET status = 'SOLD',
           winning_bid = $2,
           winning_bidder_id = $3,
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [lotId, winningBid, winningBidderId],
    );
    return parseLot(result.rows[0]!);
  }

  async findUnsoldUnallocatedByAuctionId(auctionId: string): Promise<AuctionLot[]> {
    const result = await pool.query<RawAuctionLotRow>(
      `SELECT al.*
       FROM auction_lots al
       JOIN auction_rounds ar ON ar.id = al.auction_round_id
       LEFT JOIN allocations a ON a.auction_lot_id = al.id
       WHERE ar.auction_id = $1
         AND al.status = 'UNSOLD'
         AND a.id IS NULL
       ORDER BY al.created_at ASC`,
      [auctionId],
    );
    return result.rows.map(parseLot);
  }

  async countActiveLotsByAuctionId(auctionId: string): Promise<number> {
    const result = await pool.query<{ count: string }>(
      `SELECT COUNT(*) AS count
       FROM auction_lots al
       JOIN auction_rounds ar ON ar.id = al.auction_round_id
       WHERE ar.auction_id = $1
         AND al.status IN ('PENDING', 'LIVE')`,
      [auctionId],
    );
    return parseInt(result.rows[0]!.count, 10);
  }
}

export const auctionLotRepository = new AuctionLotRepository();
