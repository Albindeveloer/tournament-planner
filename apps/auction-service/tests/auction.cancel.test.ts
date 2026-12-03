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
const TOURNAMENT_ID = '00000000-0000-0000-0000-000000000010';
const NONEXISTENT_ID = '00000000-0000-0000-0000-000000000099';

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

// ─── POST /api/v1/auctions/:id/cancel ────────────────────────────────────────

describe('POST /api/v1/auctions/:id/cancel', () => {
  it('should cancel an auction from DRAFT status', async () => {
    const auctionId = await createAuction();

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/cancel`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().data.auction.status).toBe('CANCELLED');
  });

  it('should cancel an auction from READY status', async () => {
    const auctionId = await createAuction();
    await setAuctionStatus(auctionId, 'READY');

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/cancel`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().data.auction.status).toBe('CANCELLED');
  });

  it('should cancel an auction from IN_PROGRESS status', async () => {
    const auctionId = await createAuction();
    await setAuctionStatus(auctionId, 'IN_PROGRESS');

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/cancel`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().data.auction.status).toBe('CANCELLED');
  });

  it('should return 409 INVALID_STATUS_TRANSITION when auction is COMPLETED', async () => {
    const auctionId = await createAuction();
    await setAuctionStatus(auctionId, 'COMPLETED');

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/cancel`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('INVALID_STATUS_TRANSITION');
  });

  it('should return 409 INVALID_STATUS_TRANSITION when auction is already CANCELLED', async () => {
    const auctionId = await createAuction();
    await setAuctionStatus(auctionId, 'CANCELLED');

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/cancel`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('INVALID_STATUS_TRANSITION');
  });

  it('should return 404 AUCTION_NOT_FOUND for a non-existent auction', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${NONEXISTENT_ID}/cancel`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('AUCTION_NOT_FOUND');
  });

  it('should return 400 for an invalid UUID param', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/auctions/not-a-uuid/cancel',
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(400);
  });

  it('should return 401 UNAUTHORIZED when x-user-id header is missing', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${NONEXISTENT_ID}/cancel`,
    });

    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe('UNAUTHORIZED');
  });
});
