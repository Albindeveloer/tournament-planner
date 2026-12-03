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
const TEAM_ID = '00000000-0000-0000-0000-000000000010';
const CAPTAIN_ID = '00000000-0000-0000-0000-000000000011';
const TEAM_ID_2 = '00000000-0000-0000-0000-000000000020';
const CAPTAIN_ID_2 = '00000000-0000-0000-0000-000000000021';
const NONEXISTENT_ID = '00000000-0000-0000-0000-000000000099';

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

async function setAuctionStatus(id: string, status: string): Promise<void> {
  await pool.query(`UPDATE auctions SET status = $1 WHERE id = $2`, [status, id]);
}

// ─── POST /api/v1/auctions/:id/bidders ───────────────────────────────────────

describe('POST /api/v1/auctions/:id/bidders', () => {
  it('should register a bidder and return 201 with the bidder record', async () => {
    const auctionId = await createAuction();

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/bidders`,
      headers: { 'x-user-id': USER_ID },
      payload: { team_id: TEAM_ID, captain_id: CAPTAIN_ID, budget: 500 },
    });

    expect(response.statusCode).toBe(201);
    const { bidder } = response.json().data;
    expect(bidder.id).toBeDefined();
    expect(bidder.auction_id).toBe(auctionId);
    expect(bidder.team_id).toBe(TEAM_ID);
    expect(bidder.captain_id).toBe(CAPTAIN_ID);
    expect(bidder.budget).toBe(500);
    expect(bidder.budget_remaining).toBe(500);
  });

  it('should set budget_remaining equal to budget', async () => {
    const auctionId = await createAuction();

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/bidders`,
      headers: { 'x-user-id': USER_ID },
      payload: { team_id: TEAM_ID, captain_id: CAPTAIN_ID, budget: 1000 },
    });

    expect(response.statusCode).toBe(201);
    const { bidder } = response.json().data;
    expect(bidder.budget_remaining).toBe(bidder.budget);
  });

  it('should allow multiple different teams as bidders', async () => {
    const auctionId = await createAuction();

    const r1 = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/bidders`,
      headers: { 'x-user-id': USER_ID },
      payload: { team_id: TEAM_ID, captain_id: CAPTAIN_ID, budget: 500 },
    });
    const r2 = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/bidders`,
      headers: { 'x-user-id': USER_ID },
      payload: { team_id: TEAM_ID_2, captain_id: CAPTAIN_ID_2, budget: 750 },
    });

    expect(r1.statusCode).toBe(201);
    expect(r2.statusCode).toBe(201);
  });

  it('should return 409 BIDDER_ALREADY_EXISTS when the same team is registered twice', async () => {
    const auctionId = await createAuction();

    await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/bidders`,
      headers: { 'x-user-id': USER_ID },
      payload: { team_id: TEAM_ID, captain_id: CAPTAIN_ID, budget: 500 },
    });

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/bidders`,
      headers: { 'x-user-id': USER_ID },
      payload: { team_id: TEAM_ID, captain_id: CAPTAIN_ID, budget: 500 },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('BIDDER_ALREADY_EXISTS');
  });

  it('should return 409 INVALID_AUCTION_STATUS when auction is not DRAFT', async () => {
    const auctionId = await createAuction();
    await setAuctionStatus(auctionId, 'READY');

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/bidders`,
      headers: { 'x-user-id': USER_ID },
      payload: { team_id: TEAM_ID, captain_id: CAPTAIN_ID, budget: 500 },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('INVALID_AUCTION_STATUS');
  });

  it('should return 404 AUCTION_NOT_FOUND for a non-existent auction', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${NONEXISTENT_ID}/bidders`,
      headers: { 'x-user-id': USER_ID },
      payload: { team_id: TEAM_ID, captain_id: CAPTAIN_ID, budget: 500 },
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('AUCTION_NOT_FOUND');
  });

  it('should return 400 VALIDATION_ERROR when budget is 0', async () => {
    const auctionId = await createAuction();

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/bidders`,
      headers: { 'x-user-id': USER_ID },
      payload: { team_id: TEAM_ID, captain_id: CAPTAIN_ID, budget: 0 },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('VALIDATION_ERROR');
  });

  it('should return 400 VALIDATION_ERROR when team_id is missing', async () => {
    const auctionId = await createAuction();

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/bidders`,
      headers: { 'x-user-id': USER_ID },
      payload: { captain_id: CAPTAIN_ID, budget: 500 },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('VALIDATION_ERROR');
  });

  it('should return 400 VALIDATION_ERROR when captain_id is missing', async () => {
    const auctionId = await createAuction();

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/bidders`,
      headers: { 'x-user-id': USER_ID },
      payload: { team_id: TEAM_ID, budget: 500 },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('VALIDATION_ERROR');
  });

  it('should return 400 VALIDATION_ERROR for an invalid auction UUID', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/auctions/not-a-uuid/bidders',
      headers: { 'x-user-id': USER_ID },
      payload: { team_id: TEAM_ID, captain_id: CAPTAIN_ID, budget: 500 },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('VALIDATION_ERROR');
  });

  it('should return 401 UNAUTHORIZED when x-user-id header is missing', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${NONEXISTENT_ID}/bidders`,
      payload: { team_id: TEAM_ID, captain_id: CAPTAIN_ID, budget: 500 },
    });

    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe('UNAUTHORIZED');
  });
});

// ─── GET /api/v1/auctions/:id/bidders ────────────────────────────────────────

describe('GET /api/v1/auctions/:id/bidders', () => {
  it('should return an empty list when no bidders are registered', async () => {
    const auctionId = await createAuction();

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/auctions/${auctionId}/bidders`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().data.bidders).toEqual([]);
  });

  it('should return all registered bidders', async () => {
    const auctionId = await createAuction();

    await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/bidders`,
      headers: { 'x-user-id': USER_ID },
      payload: { team_id: TEAM_ID, captain_id: CAPTAIN_ID, budget: 500 },
    });
    await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/bidders`,
      headers: { 'x-user-id': USER_ID },
      payload: { team_id: TEAM_ID_2, captain_id: CAPTAIN_ID_2, budget: 750 },
    });

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/auctions/${auctionId}/bidders`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(200);
    const { bidders } = response.json().data;
    expect(bidders).toHaveLength(2);
    expect(bidders.map((b: { team_id: string }) => b.team_id)).toContain(TEAM_ID);
    expect(bidders.map((b: { team_id: string }) => b.team_id)).toContain(TEAM_ID_2);
  });

  it('should return 404 AUCTION_NOT_FOUND for a non-existent auction', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/auctions/${NONEXISTENT_ID}/bidders`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('AUCTION_NOT_FOUND');
  });

  it('should return 401 UNAUTHORIZED when x-user-id header is missing', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/auctions/${NONEXISTENT_ID}/bidders`,
    });

    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe('UNAUTHORIZED');
  });
});
