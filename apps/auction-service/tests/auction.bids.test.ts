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
const NONEXISTENT_ID = '00000000-0000-0000-0000-000000000099';

// ─── Helpers ─────────────────────────────────────────────────────────────────

async function createAuction(bidIncrement = 5): Promise<string> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/auctions',
    headers: { 'x-user-id': CAPTAIN_A },
    payload: { tournament_id: TOURNAMENT_ID, bid_increment: bidIncrement },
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
  budget = 100,
): Promise<string> {
  const response = await app.inject({
    method: 'POST',
    url: `/api/v1/auctions/${auctionId}/bidders`,
    headers: { 'x-user-id': captainId },
    payload: { team_id: teamId, captain_id: captainId, budget },
  });
  expect(response.statusCode).toBe(201);
  return (response.json().data.bidder as { id: string }).id;
}

async function createRound(auctionId: string): Promise<string> {
  const response = await app.inject({
    method: 'POST',
    url: `/api/v1/auctions/${auctionId}/rounds`,
    headers: { 'x-user-id': CAPTAIN_A },
  });
  expect(response.statusCode).toBe(201);
  return (response.json().data.round as { id: string }).id;
}

async function createLot(
  auctionId: string,
  roundId: string,
  startingPrice = 10,
): Promise<string> {
  const response = await app.inject({
    method: 'POST',
    url: `/api/v1/auctions/${auctionId}/rounds/${roundId}/lots`,
    headers: { 'x-user-id': CAPTAIN_A },
    payload: { participant_id: PARTICIPANT_ID, starting_price: startingPrice },
  });
  expect(response.statusCode).toBe(201);
  return (response.json().data.lot as { id: string }).id;
}

async function openLot(auctionId: string, roundId: string, lotId: string): Promise<void> {
  const response = await app.inject({
    method: 'POST',
    url: `/api/v1/auctions/${auctionId}/rounds/${roundId}/lots/${lotId}/open`,
    headers: { 'x-user-id': CAPTAIN_A },
  });
  expect(response.statusCode).toBe(200);
}

// Full setup: auction DRAFT → bidders → READY → round → lot → lot LIVE
async function setupLiveLot(
  bidIncrement = 5,
  startingPrice = 10,
): Promise<{ auctionId: string; roundId: string; lotId: string }> {
  const auctionId = await createAuction(bidIncrement);
  // Bidders must be added while auction is DRAFT
  await addBidder(auctionId, CAPTAIN_A, TEAM_A);
  await addBidder(auctionId, CAPTAIN_B, TEAM_B);
  await setAuctionStatus(auctionId, 'READY');
  const roundId = await createRound(auctionId);
  const lotId = await createLot(auctionId, roundId, startingPrice);
  await openLot(auctionId, roundId, lotId);
  return { auctionId, roundId, lotId };
}

// ─── POST /api/v1/auctions/:id/lots/:lotId/bids ───────────────────────────────

describe('POST /api/v1/auctions/:id/lots/:lotId/bids', () => {
  it('should accept a valid first bid equal to starting price and return 201', async () => {
    const { auctionId, lotId } = await setupLiveLot(5, 10);

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/lots/${lotId}/bids`,
      headers: { 'x-user-id': CAPTAIN_A },
      payload: { amount: 10 },
    });

    expect(response.statusCode).toBe(201);
    const { bid } = response.json().data;
    expect(bid.id).toBeDefined();
    expect(bid.auction_lot_id).toBe(lotId);
    expect(bid.amount).toBe(10);
    expect(bid.created_at).toBeDefined();
  });

  it('should accept a first bid above starting price', async () => {
    const { auctionId, lotId } = await setupLiveLot(5, 10);

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/lots/${lotId}/bids`,
      headers: { 'x-user-id': CAPTAIN_A },
      payload: { amount: 20 },
    });

    expect(response.statusCode).toBe(201);
    expect(response.json().data.bid.amount).toBe(20);
  });

  it('should accept a subsequent bid of current_bid + increment', async () => {
    // bid_increment = 5, starting_price = 10
    const { auctionId, lotId } = await setupLiveLot(5, 10);

    // Captain A bids 10
    await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/lots/${lotId}/bids`,
      headers: { 'x-user-id': CAPTAIN_A },
      payload: { amount: 10 },
    });

    // Captain B bids 15 (10 + 5)
    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/lots/${lotId}/bids`,
      headers: { 'x-user-id': CAPTAIN_B },
      payload: { amount: 15 },
    });

    expect(response.statusCode).toBe(201);
    expect(response.json().data.bid.amount).toBe(15);
  });

  it('should update lot current_bid and current_bidder_id after a successful bid', async () => {
    const { auctionId, roundId, lotId } = await setupLiveLot(5, 10);

    await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/lots/${lotId}/bids`,
      headers: { 'x-user-id': CAPTAIN_A },
      payload: { amount: 10 },
    });

    // Fetch the lot to verify state was updated
    const lotResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/auctions/${auctionId}/rounds/${roundId}/lots/${lotId}`,
      headers: { 'x-user-id': CAPTAIN_A },
    });

    expect(lotResponse.statusCode).toBe(200);
    const { lot } = lotResponse.json().data;
    expect(lot.current_bid).toBe(10);
    expect(lot.current_bidder_id).toBeDefined();
  });

  it('should return 404 LOT_NOT_FOUND for a non-existent lot', async () => {
    const { auctionId } = await setupLiveLot();

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/lots/${NONEXISTENT_ID}/bids`,
      headers: { 'x-user-id': CAPTAIN_A },
      payload: { amount: 10 },
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('LOT_NOT_FOUND');
  });

  it('should return 404 LOT_NOT_FOUND when lotId belongs to a different auction', async () => {
    const TOURNAMENT_ID_2 = '00000000-0000-0000-0000-000000000011';
    const { auctionId } = await setupLiveLot();

    // Create a second auction with its own lot
    const response1 = await app.inject({
      method: 'POST',
      url: '/api/v1/auctions',
      headers: { 'x-user-id': CAPTAIN_A },
      payload: { tournament_id: TOURNAMENT_ID_2, bid_increment: 5 },
    });
    expect(response1.statusCode).toBe(201);
    const auctionId2 = (response1.json().data.auction as { id: string }).id;
    await addBidder(auctionId2, CAPTAIN_A, TEAM_A);
    await setAuctionStatus(auctionId2, 'READY');
    const roundId2 = await createRound(auctionId2);
    const response0 = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId2}/rounds/${roundId2}/lots`,
      headers: { 'x-user-id': CAPTAIN_A },
      payload: { participant_id: '00000000-0000-0000-0000-000000000031', starting_price: 10 },
    });
    expect(response0.statusCode).toBe(201);
    const lotId2 = (response0.json().data.lot as { id: string }).id;

    // Try to bid on lot from auction2 using auction1's id
    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/lots/${lotId2}/bids`,
      headers: { 'x-user-id': CAPTAIN_A },
      payload: { amount: 10 },
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('LOT_NOT_FOUND');
  });

  it('should return 403 BIDDER_NOT_REGISTERED when captain is not a bidder in the auction', async () => {
    const { auctionId, lotId } = await setupLiveLot();
    const OUTSIDER = '00000000-0000-0000-0000-000000000050';

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/lots/${lotId}/bids`,
      headers: { 'x-user-id': OUTSIDER },
      payload: { amount: 10 },
    });

    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe('BIDDER_NOT_REGISTERED');
  });

  it('should return 409 LOT_NOT_LIVE when lot is PENDING', async () => {
    const auctionId = await createAuction();
    await addBidder(auctionId, CAPTAIN_A, TEAM_A);
    await setAuctionStatus(auctionId, 'READY');
    const roundId = await createRound(auctionId);
    const lotId = await createLot(auctionId, roundId);
    // lot is PENDING — not opened

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/lots/${lotId}/bids`,
      headers: { 'x-user-id': CAPTAIN_A },
      payload: { amount: 10 },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('LOT_NOT_LIVE');
  });

  it('should return 409 BID_TOO_LOW when first bid is below starting price', async () => {
    const { auctionId, lotId } = await setupLiveLot(5, 10);

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/lots/${lotId}/bids`,
      headers: { 'x-user-id': CAPTAIN_A },
      payload: { amount: 9 },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('BID_TOO_LOW');
  });

  it('should return 409 BID_TOO_LOW when subsequent bid is below current_bid + increment', async () => {
    // bid_increment = 5, starting_price = 10
    const { auctionId, lotId } = await setupLiveLot(5, 10);

    // Captain A bids 10
    await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/lots/${lotId}/bids`,
      headers: { 'x-user-id': CAPTAIN_A },
      payload: { amount: 10 },
    });

    // Captain B bids 14 — needs at least 15 (10 + 5)
    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/lots/${lotId}/bids`,
      headers: { 'x-user-id': CAPTAIN_B },
      payload: { amount: 14 },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('BID_TOO_LOW');
  });

  it('should return 409 INSUFFICIENT_BUDGET when bid exceeds budget_remaining', async () => {
    // budget = 15, starting_price = 10
    const auctionId = await createAuction(5);
    await addBidder(auctionId, CAPTAIN_A, TEAM_A, 15);
    await setAuctionStatus(auctionId, 'READY');
    const roundId = await createRound(auctionId);
    const lotId = await createLot(auctionId, roundId, 10);
    await openLot(auctionId, roundId, lotId);

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/lots/${lotId}/bids`,
      headers: { 'x-user-id': CAPTAIN_A },
      payload: { amount: 20 },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('INSUFFICIENT_BUDGET');
  });

  it('should return 400 VALIDATION_ERROR for an invalid lot UUID', async () => {
    const { auctionId } = await setupLiveLot();

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/lots/not-a-uuid/bids`,
      headers: { 'x-user-id': CAPTAIN_A },
      payload: { amount: 10 },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('VALIDATION_ERROR');
  });

  it('should return 400 VALIDATION_ERROR when amount is zero', async () => {
    const { auctionId, lotId } = await setupLiveLot();

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/lots/${lotId}/bids`,
      headers: { 'x-user-id': CAPTAIN_A },
      payload: { amount: 0 },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('VALIDATION_ERROR');
  });

  it('should return 401 UNAUTHORIZED when x-user-id header is missing', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${NONEXISTENT_ID}/lots/${NONEXISTENT_ID}/bids`,
      payload: { amount: 10 },
    });

    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe('UNAUTHORIZED');
  });
});
