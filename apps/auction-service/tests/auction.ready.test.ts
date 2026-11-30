import { beforeAll, afterAll, beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import { pool } from '../src/infrastructure/database/postgres.js';

const app = buildApp();

beforeAll(async () => {
  await app.ready();
});

beforeEach(async () => {
  await pool.query('DELETE FROM bids; DELETE FROM allocations; DELETE FROM auctions;');
  vi.restoreAllMocks();
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await app.close();
  await pool.end();
});

const USER_ID = '00000000-0000-0000-0000-000000000001';
const TOURNAMENT_ID = '00000000-0000-0000-0000-000000000002';
const TEAM_ID = '00000000-0000-0000-0000-000000000003';
const CAPTAIN_ID = '00000000-0000-0000-0000-000000000004';

// ─── Helpers ─────────────────────────────────────────────────────────────────

async function createAuction(): Promise<string> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/auctions',
    headers: { 'x-user-id': USER_ID },
    payload: { tournament_id: TOURNAMENT_ID },
  });
  expect(response.statusCode).toBe(201);
  return (response.json().data.auction as { id: string }).id;
}

async function seedBidder(auctionId: string): Promise<void> {
  await pool.query(
    `INSERT INTO auction_bidders (auction_id, team_id, captain_id, budget, budget_remaining)
     VALUES ($1, $2, $3, $4, $4)`,
    [auctionId, TEAM_ID, CAPTAIN_ID, 1000],
  );
}

function mockTournamentOk(): void {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response(
      JSON.stringify({
        data: {
          tournament: {
            status: 'TEAMS_FINALIZED',
            team_formation_mode: 'AUCTION',
          },
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    ),
  );
}

// ─── POST /api/v1/auctions/:id/ready ─────────────────────────────────────────

describe('POST /api/v1/auctions/:id/ready', () => {
  it('should transition DRAFT → READY and return 200', async () => {
    const auctionId = await createAuction();
    await seedBidder(auctionId);
    mockTournamentOk();

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/ready`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(200);
    const { auction } = response.json().data;
    expect(auction.status).toBe('READY');
    expect(auction.id).toBe(auctionId);
  });

  it('should return 404 AUCTION_NOT_FOUND for a non-existent auction', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/auctions/00000000-0000-0000-0000-000000000099/ready',
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('AUCTION_NOT_FOUND');
  });

  it('should return 409 INVALID_STATUS_TRANSITION when auction is already READY', async () => {
    const auctionId = await createAuction();
    await seedBidder(auctionId);
    mockTournamentOk();
    // First call succeeds
    await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/ready`,
      headers: { 'x-user-id': USER_ID },
    });
    // Second call: already READY
    mockTournamentOk();
    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/ready`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('INVALID_STATUS_TRANSITION');
  });

  it('should return 409 INVALID_STATUS_TRANSITION when auction is CANCELLED', async () => {
    const auctionId = await createAuction();
    await pool.query(`UPDATE auctions SET status = 'CANCELLED' WHERE id = $1`, [auctionId]);

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/ready`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('INVALID_STATUS_TRANSITION');
  });

  it('should return 409 NO_BIDDERS_REGISTERED when no bidders are registered', async () => {
    const auctionId = await createAuction();
    // No bidder seeded

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/ready`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('NO_BIDDERS_REGISTERED');
  });

  it('should return 409 AUCTION_MODE_REQUIRED when tournament uses MANUAL formation mode', async () => {
    const auctionId = await createAuction();
    await seedBidder(auctionId);
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          data: {
            tournament: { status: 'TEAMS_FINALIZED', team_formation_mode: 'MANUAL' },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/ready`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('AUCTION_MODE_REQUIRED');
  });

  it('should return 409 TOURNAMENT_NOT_READY when tournament is not TEAMS_FINALIZED', async () => {
    const auctionId = await createAuction();
    await seedBidder(auctionId);
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          data: {
            tournament: { status: 'REGISTRATION_CLOSED', team_formation_mode: 'AUCTION' },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/ready`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('TOURNAMENT_NOT_READY');
  });

  it('should return 404 TOURNAMENT_NOT_FOUND when tournament service returns 404', async () => {
    const auctionId = await createAuction();
    await seedBidder(auctionId);
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({ error: { code: 'TOURNAMENT_NOT_FOUND', message: 'Not found' } }),
        { status: 404, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/ready`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('TOURNAMENT_NOT_FOUND');
  });

  it('should return 503 SERVICE_UNAVAILABLE when tournament service is unreachable', async () => {
    const auctionId = await createAuction();
    await seedBidder(auctionId);
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('ECONNREFUSED'));

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/ready`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(503);
    expect(response.json().error.code).toBe('SERVICE_UNAVAILABLE');
  });

  it('should return 400 VALIDATION_ERROR for an invalid auction UUID', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/auctions/not-a-uuid/ready',
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('VALIDATION_ERROR');
  });

  it('should return 401 UNAUTHORIZED when x-user-id header is missing', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/auctions/00000000-0000-0000-0000-000000000099/ready',
    });

    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe('UNAUTHORIZED');
  });
});
