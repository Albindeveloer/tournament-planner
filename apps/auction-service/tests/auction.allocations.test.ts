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
const CAPTAIN_ID_A = '00000000-0000-0000-0000-000000000002';
const TOURNAMENT_ID = '00000000-0000-0000-0000-000000000010';
const OTHER_TOURNAMENT_ID = '00000000-0000-0000-0000-000000000011';
const TEAM_ID_A = '00000000-0000-0000-0000-000000000020';
const TEAM_ID_B = '00000000-0000-0000-0000-000000000021';
const PARTICIPANT_ID_1 = '00000000-0000-0000-0000-000000000030';
const PARTICIPANT_ID_2 = '00000000-0000-0000-0000-000000000031';
const PARTICIPANT_ID_3 = '00000000-0000-0000-0000-000000000032';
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

async function addBidder(
  auctionId: string,
  captainId: string,
  teamId: string,
  budget: number,
): Promise<string> {
  const response = await app.inject({
    method: 'POST',
    url: `/api/v1/auctions/${auctionId}/bidders`,
    headers: { 'x-user-id': USER_ID },
    payload: { team_id: teamId, captain_id: captainId, budget },
  });
  expect(response.statusCode).toBe(201);
  return (response.json().data.bidder as { id: string }).id;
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

async function createLot(
  auctionId: string,
  roundId: string,
  participantId: string,
  startingPrice = 10,
): Promise<string> {
  const response = await app.inject({
    method: 'POST',
    url: `/api/v1/auctions/${auctionId}/rounds/${roundId}/lots`,
    headers: { 'x-user-id': USER_ID },
    payload: { participant_id: participantId, starting_price: startingPrice },
  });
  expect(response.statusCode).toBe(201);
  return (response.json().data.lot as { id: string }).id;
}

async function openLot(auctionId: string, roundId: string, lotId: string): Promise<void> {
  const response = await app.inject({
    method: 'POST',
    url: `/api/v1/auctions/${auctionId}/rounds/${roundId}/lots/${lotId}/open`,
    headers: { 'x-user-id': USER_ID },
  });
  expect(response.statusCode).toBe(200);
}

async function closeLot(auctionId: string, roundId: string, lotId: string): Promise<void> {
  const response = await app.inject({
    method: 'POST',
    url: `/api/v1/auctions/${auctionId}/rounds/${roundId}/lots/${lotId}/close`,
    headers: { 'x-user-id': USER_ID },
  });
  expect(response.statusCode).toBe(200);
}

// Creates an auction in IN_PROGRESS status with one bidder and one UNSOLD lot
async function setupAuctionWithUnsoldLot(
  participantId = PARTICIPANT_ID_1,
): Promise<{ auctionId: string; roundId: string; lotId: string; bidderId: string }> {
  const auctionId = await createAuction();
  const bidderId = await addBidder(auctionId, USER_ID, TEAM_ID_A, 100);
  await setAuctionStatus(auctionId, 'IN_PROGRESS');
  const roundId = await createRound(auctionId);
  const lotId = await createLot(auctionId, roundId, participantId);
  await openLot(auctionId, roundId, lotId);
  await closeLot(auctionId, roundId, lotId); // no bid placed → UNSOLD
  return { auctionId, roundId, lotId, bidderId };
}

// ─── GET /api/v1/auctions/:id/allocations ────────────────────────────────────

describe('GET /api/v1/auctions/:id/allocations', () => {
  it('should return an empty list when no allocations exist', async () => {
    const auctionId = await createAuction();

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/auctions/${auctionId}/allocations`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().data.allocations).toEqual([]);
  });

  it('should return AUTO_ALLOCATION records after auto-allocate', async () => {
    const { auctionId } = await setupAuctionWithUnsoldLot();

    await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/auto-allocate`,
      headers: { 'x-user-id': USER_ID },
    });

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/auctions/${auctionId}/allocations`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(200);
    const { allocations } = response.json().data;
    expect(allocations).toHaveLength(1);
    expect(allocations[0].allocation_type).toBe('AUTO_ALLOCATION');
    expect(allocations[0].participant_id).toBe(PARTICIPANT_ID_1);
  });

  it('should return 404 AUCTION_NOT_FOUND for a non-existent auction', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/auctions/${NONEXISTENT_ID}/allocations`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('AUCTION_NOT_FOUND');
  });

  it('should return 401 UNAUTHORIZED when x-user-id header is missing', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/auctions/${NONEXISTENT_ID}/allocations`,
    });

    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe('UNAUTHORIZED');
  });
});

// ─── POST /api/v1/auctions/:id/auto-allocate ─────────────────────────────────

describe('POST /api/v1/auctions/:id/auto-allocate', () => {
  it('should allocate a single UNSOLD participant to the only bidder', async () => {
    const { auctionId, bidderId } = await setupAuctionWithUnsoldLot();

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/auto-allocate`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(200);
    const { allocations } = response.json().data;
    expect(allocations).toHaveLength(1);
    expect(allocations[0].allocation_type).toBe('AUTO_ALLOCATION');
    expect(allocations[0].participant_id).toBe(PARTICIPANT_ID_1);
    expect(allocations[0].bidder_id).toBe(bidderId);
    expect(allocations[0].auction_id).toBe(auctionId);
  });

  it('should distribute multiple UNSOLD lots round-robin ordered by budget_remaining DESC', async () => {
    // bidderA has 100, bidderB has 50 → sorted order: [bidderA, bidderB]
    // 3 unsold lots: lot1→bidderA, lot2→bidderB, lot3→bidderA
    const auctionId = await createAuction();
    const bidderAId = await addBidder(auctionId, USER_ID, TEAM_ID_A, 100);
    const bidderBId = await addBidder(auctionId, CAPTAIN_ID_A, TEAM_ID_B, 50);
    await setAuctionStatus(auctionId, 'IN_PROGRESS');
    const roundId = await createRound(auctionId);

    const lotId1 = await createLot(auctionId, roundId, PARTICIPANT_ID_1);
    await openLot(auctionId, roundId, lotId1);
    await closeLot(auctionId, roundId, lotId1);

    const lotId2 = await createLot(auctionId, roundId, PARTICIPANT_ID_2);
    await openLot(auctionId, roundId, lotId2);
    await closeLot(auctionId, roundId, lotId2);

    const lotId3 = await createLot(auctionId, roundId, PARTICIPANT_ID_3);
    await openLot(auctionId, roundId, lotId3);
    await closeLot(auctionId, roundId, lotId3);

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/auto-allocate`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(200);
    const { allocations } = response.json().data;
    expect(allocations).toHaveLength(3);

    const byParticipant = Object.fromEntries(
      allocations.map((a: { participant_id: string; bidder_id: string }) => [
        a.participant_id,
        a.bidder_id,
      ]),
    );
    expect(byParticipant[PARTICIPANT_ID_1]).toBe(bidderAId); // index 0 → highest budget
    expect(byParticipant[PARTICIPANT_ID_2]).toBe(bidderBId); // index 1 → second bidder
    expect(byParticipant[PARTICIPANT_ID_3]).toBe(bidderAId); // index 2 % 2 = 0 → wraps back
  });

  it('should return 200 with empty array when no UNSOLD lots remain (idempotent)', async () => {
    const auctionId = await createAuction();
    await addBidder(auctionId, USER_ID, TEAM_ID_A, 100);
    await setAuctionStatus(auctionId, 'IN_PROGRESS');
    // No lots created at all

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/auto-allocate`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().data.allocations).toEqual([]);
  });

  it('should be idempotent: calling auto-allocate twice does not duplicate allocations', async () => {
    const { auctionId } = await setupAuctionWithUnsoldLot();

    await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/auto-allocate`,
      headers: { 'x-user-id': USER_ID },
    });

    const secondResponse = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/auto-allocate`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(secondResponse.statusCode).toBe(200);
    expect(secondResponse.json().data.allocations).toEqual([]);

    // Confirm only one allocation in total
    const { rows } = await pool.query(
      `SELECT COUNT(*) AS count FROM allocations WHERE auction_id = $1`,
      [auctionId],
    );
    expect(parseInt(rows[0].count, 10)).toBe(1);
  });

  it('should return 409 INVALID_STATUS_TRANSITION when auction is DRAFT', async () => {
    const auctionId = await createAuction();

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/auto-allocate`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('INVALID_STATUS_TRANSITION');
  });

  it('should return 409 INVALID_STATUS_TRANSITION when auction is COMPLETED', async () => {
    const auctionId = await createAuction();
    await setAuctionStatus(auctionId, 'COMPLETED');

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/auto-allocate`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('INVALID_STATUS_TRANSITION');
  });

  it('should return 404 AUCTION_NOT_FOUND for a non-existent auction', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${NONEXISTENT_ID}/auto-allocate`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('AUCTION_NOT_FOUND');
  });

  it('should return 401 UNAUTHORIZED when x-user-id header is missing', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${NONEXISTENT_ID}/auto-allocate`,
    });

    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe('UNAUTHORIZED');
  });
});

// ─── POST /api/v1/auctions/:id/complete ──────────────────────────────────────

describe('POST /api/v1/auctions/:id/complete', () => {
  it('should transition IN_PROGRESS auction to COMPLETED when no active lots remain', async () => {
    const { auctionId } = await setupAuctionWithUnsoldLot();
    // Auto-allocate to clear UNSOLD lots first (they don't block complete, only PENDING/LIVE do)

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/complete`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(200);
    const { auction } = response.json().data;
    expect(auction.status).toBe('COMPLETED');
  });

  it('should return 409 ACTIVE_LOTS_REMAINING when PENDING lots exist', async () => {
    const auctionId = await createAuction();
    await addBidder(auctionId, USER_ID, TEAM_ID_A, 100);
    await setAuctionStatus(auctionId, 'IN_PROGRESS');
    const roundId = await createRound(auctionId);
    await createLot(auctionId, roundId, PARTICIPANT_ID_1); // stays PENDING

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/complete`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('ACTIVE_LOTS_REMAINING');
  });

  it('should return 409 ACTIVE_LOTS_REMAINING when a LIVE lot exists', async () => {
    const auctionId = await createAuction();
    await addBidder(auctionId, USER_ID, TEAM_ID_A, 100);
    await setAuctionStatus(auctionId, 'IN_PROGRESS');
    const roundId = await createRound(auctionId);
    const lotId = await createLot(auctionId, roundId, PARTICIPANT_ID_1);
    await openLot(auctionId, roundId, lotId); // now LIVE

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/complete`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('ACTIVE_LOTS_REMAINING');
  });

  it('should return 409 INVALID_STATUS_TRANSITION when auction is DRAFT', async () => {
    const auctionId = await createAuction();

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/complete`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('INVALID_STATUS_TRANSITION');
  });

  it('should return 409 INVALID_STATUS_TRANSITION when auction is READY', async () => {
    const auctionId = await createAuction();
    await setAuctionStatus(auctionId, 'READY');

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/complete`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('INVALID_STATUS_TRANSITION');
  });

  it('should return 409 INVALID_STATUS_TRANSITION when auction is already COMPLETED', async () => {
    const auctionId = await createAuction();
    await setAuctionStatus(auctionId, 'COMPLETED');

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/complete`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('INVALID_STATUS_TRANSITION');
  });

  it('should return 404 AUCTION_NOT_FOUND for a non-existent auction', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${NONEXISTENT_ID}/complete`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('AUCTION_NOT_FOUND');
  });

  it('should return 401 UNAUTHORIZED when x-user-id header is missing', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${NONEXISTENT_ID}/complete`,
    });

    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe('UNAUTHORIZED');
  });
});
