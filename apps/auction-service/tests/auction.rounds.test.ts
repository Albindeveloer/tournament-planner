import { beforeAll, afterAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { pool } from '../src/infrastructure/database/postgres.js';

const app = buildApp();

beforeAll(async () => {
  await app.ready();
});

beforeEach(async () => {
  await pool.query('DELETE FROM bids; DELETE FROM allocations; DELETE FROM auctions;');
});

afterAll(async () => {
  await app.close();
  await pool.end();
});

const USER_ID = '00000000-0000-0000-0000-000000000001';
const TOURNAMENT_ID = '00000000-0000-0000-0000-000000000002';
const OTHER_TOURNAMENT_ID = '00000000-0000-0000-0000-000000000003';
const NONEXISTENT_ID = '00000000-0000-0000-0000-000000000099';

// ─── Helpers ─────────────────────────────────────────────────────────────────

async function createAuction(tournamentId = TOURNAMENT_ID): Promise<string> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/auctions',
    headers: { 'x-user-id': USER_ID },
    payload: { tournament_id: tournamentId },
  });
  expect(response.statusCode).toBe(201);
  return (response.json().data.auction as { id: string }).id;
}

async function setAuctionStatus(id: string, status: string): Promise<void> {
  await pool.query(`UPDATE auctions SET status = $1 WHERE id = $2`, [status, id]);
}

async function createRound(auctionId: string): Promise<string> {
  const response = await app.inject({
    method: 'POST',
    url: `/api/v1/auctions/${auctionId}/rounds`,
    headers: { 'x-user-id': USER_ID },
  });
  expect(response.statusCode).toBe(201);
  return (response.json().data.round as { id: string }).id;
}

// ─── POST /api/v1/auctions/:id/rounds ────────────────────────────────────────

describe('POST /api/v1/auctions/:id/rounds', () => {
  it('should create round 1 when auction is READY and return 201', async () => {
    const auctionId = await createAuction();
    await setAuctionStatus(auctionId, 'READY');

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/rounds`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(201);
    const { round } = response.json().data;
    expect(round.auction_id).toBe(auctionId);
    expect(round.round_number).toBe(1);
    expect(round.status).toBe('PENDING');
    expect(round.id).toBeDefined();
  });

  it('should create round 2 when auction is IN_PROGRESS', async () => {
    const auctionId = await createAuction();
    await setAuctionStatus(auctionId, 'READY');
    await createRound(auctionId);
    await setAuctionStatus(auctionId, 'IN_PROGRESS');

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/rounds`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(201);
    const { round } = response.json().data;
    expect(round.round_number).toBe(2);
    expect(round.status).toBe('PENDING');
  });

  it('should return 404 AUCTION_NOT_FOUND for a non-existent auction', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${NONEXISTENT_ID}/rounds`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('AUCTION_NOT_FOUND');
  });

  it('should return 409 INVALID_AUCTION_STATUS when auction is DRAFT', async () => {
    const auctionId = await createAuction();
    // auction starts as DRAFT

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/rounds`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('INVALID_AUCTION_STATUS');
  });

  it('should return 409 INVALID_AUCTION_STATUS when auction is COMPLETED', async () => {
    const auctionId = await createAuction();
    await setAuctionStatus(auctionId, 'COMPLETED');

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/rounds`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('INVALID_AUCTION_STATUS');
  });

  it('should return 409 MAXIMUM_ROUNDS_REACHED when attempting a 3rd round', async () => {
    const auctionId = await createAuction();
    await setAuctionStatus(auctionId, 'READY');
    await createRound(auctionId);
    await setAuctionStatus(auctionId, 'IN_PROGRESS');
    await createRound(auctionId);
    // Both rounds created — third attempt must fail

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/rounds`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('MAXIMUM_ROUNDS_REACHED');
  });

  it('should return 400 VALIDATION_ERROR for an invalid auction UUID', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/auctions/not-a-uuid/rounds',
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('VALIDATION_ERROR');
  });

  it('should return 401 UNAUTHORIZED when x-user-id header is missing', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${NONEXISTENT_ID}/rounds`,
    });

    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe('UNAUTHORIZED');
  });
});

// ─── GET /api/v1/auctions/:id/rounds ─────────────────────────────────────────

describe('GET /api/v1/auctions/:id/rounds', () => {
  it('should return an empty list when no rounds exist', async () => {
    const auctionId = await createAuction();

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/auctions/${auctionId}/rounds`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().data.rounds).toEqual([]);
  });

  it('should return rounds ordered by round_number ASC', async () => {
    const auctionId = await createAuction();
    await setAuctionStatus(auctionId, 'READY');
    await createRound(auctionId);
    await setAuctionStatus(auctionId, 'IN_PROGRESS');
    await createRound(auctionId);

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/auctions/${auctionId}/rounds`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(200);
    const { rounds } = response.json().data;
    expect(rounds).toHaveLength(2);
    expect(rounds[0].round_number).toBe(1);
    expect(rounds[1].round_number).toBe(2);
  });

  it('should return 404 AUCTION_NOT_FOUND for a non-existent auction', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/auctions/${NONEXISTENT_ID}/rounds`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('AUCTION_NOT_FOUND');
  });
});

// ─── GET /api/v1/auctions/:id/rounds/:roundId ────────────────────────────────

describe('GET /api/v1/auctions/:id/rounds/:roundId', () => {
  it('should return a round by id', async () => {
    const auctionId = await createAuction();
    await setAuctionStatus(auctionId, 'READY');
    const roundId = await createRound(auctionId);

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/auctions/${auctionId}/rounds/${roundId}`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(200);
    const { round } = response.json().data;
    expect(round.id).toBe(roundId);
    expect(round.round_number).toBe(1);
    expect(round.auction_id).toBe(auctionId);
  });

  it('should return 404 ROUND_NOT_FOUND when round does not exist', async () => {
    const auctionId = await createAuction();

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/auctions/${auctionId}/rounds/${NONEXISTENT_ID}`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('ROUND_NOT_FOUND');
  });

  it('should return 404 ROUND_NOT_FOUND when round belongs to a different auction', async () => {
    const auctionId = await createAuction();
    await setAuctionStatus(auctionId, 'READY');
    const roundId = await createRound(auctionId);

    // A second auction — round belongs to auctionId, not otherAuctionId
    const otherAuctionId = await createAuction(OTHER_TOURNAMENT_ID);

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/auctions/${otherAuctionId}/rounds/${roundId}`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('ROUND_NOT_FOUND');
  });
});
