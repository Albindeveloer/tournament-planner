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

const CAPTAIN_A = '00000000-0000-0000-0000-000000000001';
const CAPTAIN_B = '00000000-0000-0000-0000-000000000002';
const TOURNAMENT_ID = '00000000-0000-0000-0000-000000000010';
const TEAM_A = '00000000-0000-0000-0000-000000000020';
const TEAM_B = '00000000-0000-0000-0000-000000000021';
const PARTICIPANT_ID = '00000000-0000-0000-0000-000000000030';

// ─── Helpers ─────────────────────────────────────────────────────────────────

async function setupLiveLot(
  bidIncrement = 5,
  startingPrice = 10,
): Promise<{ auctionId: string; lotId: string }> {
  const createRes = await app.inject({
    method: 'POST',
    url: '/api/v1/auctions',
    headers: { 'x-user-id': CAPTAIN_A },
    payload: { tournament_id: TOURNAMENT_ID, bid_increment: bidIncrement },
  });
  expect(createRes.statusCode).toBe(201);
  const auctionId = (createRes.json().data.auction as { id: string }).id;

  for (const { captainId, teamId } of [
    { captainId: CAPTAIN_A, teamId: TEAM_A },
    { captainId: CAPTAIN_B, teamId: TEAM_B },
  ]) {
    const r = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/bidders`,
      headers: { 'x-user-id': CAPTAIN_A },
      payload: { team_id: teamId, captain_id: captainId, budget: 200 },
    });
    expect(r.statusCode).toBe(201);
  }

  await pool.query(`UPDATE auctions SET status = 'READY' WHERE id = $1`, [auctionId]);

  const roundRes = await app.inject({
    method: 'POST',
    url: `/api/v1/auctions/${auctionId}/rounds`,
    headers: { 'x-user-id': CAPTAIN_A },
  });
  expect(roundRes.statusCode).toBe(201);
  const roundId = (roundRes.json().data.round as { id: string }).id;

  const lotRes = await app.inject({
    method: 'POST',
    url: `/api/v1/auctions/${auctionId}/rounds/${roundId}/lots`,
    headers: { 'x-user-id': CAPTAIN_A },
    payload: { participant_id: PARTICIPANT_ID, starting_price: startingPrice },
  });
  expect(lotRes.statusCode).toBe(201);
  const lotId = (lotRes.json().data.lot as { id: string }).id;

  const openRes = await app.inject({
    method: 'POST',
    url: `/api/v1/auctions/${auctionId}/rounds/${roundId}/lots/${lotId}/open`,
    headers: { 'x-user-id': CAPTAIN_A },
  });
  expect(openRes.statusCode).toBe(200);

  return { auctionId, lotId };
}

// ─── Concurrent bid tests ─────────────────────────────────────────────────────

describe('concurrent bids on a LIVE lot', () => {
  it('should allow exactly one bid to win when two bidders race at the minimum price', async () => {
    const { auctionId, lotId } = await setupLiveLot(5, 10);

    // Both captains bid the starting price simultaneously
    const [resA, resB] = await Promise.all([
      app.inject({
        method: 'POST',
        url: `/api/v1/auctions/${auctionId}/lots/${lotId}/bids`,
        headers: { 'x-user-id': CAPTAIN_A },
        payload: { amount: 10 },
      }),
      app.inject({
        method: 'POST',
        url: `/api/v1/auctions/${auctionId}/lots/${lotId}/bids`,
        headers: { 'x-user-id': CAPTAIN_B },
        payload: { amount: 10 },
      }),
    ]);

    const statuses = [resA.statusCode, resB.statusCode].sort();

    // Exactly one must succeed and one must be rejected
    expect(statuses).toEqual([201, 409]);

    const failedRes = resA.statusCode === 409 ? resA : resB;
    expect(failedRes.json().error.code).toBe('BID_TOO_LOW');
  });

  it('should record exactly one bid row in the database after a concurrent race', async () => {
    const { auctionId, lotId } = await setupLiveLot(5, 10);

    await Promise.all([
      app.inject({
        method: 'POST',
        url: `/api/v1/auctions/${auctionId}/lots/${lotId}/bids`,
        headers: { 'x-user-id': CAPTAIN_A },
        payload: { amount: 10 },
      }),
      app.inject({
        method: 'POST',
        url: `/api/v1/auctions/${auctionId}/lots/${lotId}/bids`,
        headers: { 'x-user-id': CAPTAIN_B },
        payload: { amount: 10 },
      }),
    ]);

    const { rows } = await pool.query(
      `SELECT COUNT(*) AS count FROM bids WHERE auction_lot_id = $1`,
      [lotId],
    );
    expect(parseInt(rows[0].count, 10)).toBe(1);
  });
});
