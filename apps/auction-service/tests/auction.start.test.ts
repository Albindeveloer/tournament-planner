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
  await pool.query('UPDATE auctions SET status = $1 WHERE id = $2', [status, id]);
}

// ─── POST /api/v1/auctions/:id/start ─────────────────────────────────────────

describe('POST /api/v1/auctions/:id/start', () => {
  it('should transition a READY auction to IN_PROGRESS and return 200', async () => {
    const id = await createAuction();
    await setAuctionStatus(id, 'READY');

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${id}/start`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(200);
    const { auction } = response.json().data;
    expect(auction.id).toBe(id);
    expect(auction.status).toBe('IN_PROGRESS');
  });

  it('should return 404 AUCTION_NOT_FOUND for a non-existent auction', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${NONEXISTENT_ID}/start`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('AUCTION_NOT_FOUND');
  });

  it('should return 409 INVALID_STATUS_TRANSITION when auction is DRAFT', async () => {
    const id = await createAuction();
    // auction is DRAFT by default

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${id}/start`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('INVALID_STATUS_TRANSITION');
  });

  it('should return 409 INVALID_STATUS_TRANSITION when auction is already IN_PROGRESS', async () => {
    const id = await createAuction();
    await setAuctionStatus(id, 'IN_PROGRESS');

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${id}/start`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('INVALID_STATUS_TRANSITION');
  });

  it('should return 409 INVALID_STATUS_TRANSITION when auction is COMPLETED', async () => {
    const id = await createAuction();
    await setAuctionStatus(id, 'COMPLETED');

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${id}/start`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('INVALID_STATUS_TRANSITION');
  });

  it('should return 400 VALIDATION_ERROR for an invalid auction UUID', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/auctions/not-a-uuid/start',
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('VALIDATION_ERROR');
  });

  it('should return 401 UNAUTHORIZED when x-user-id header is missing', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${NONEXISTENT_ID}/start`,
    });

    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe('UNAUTHORIZED');
  });
});
