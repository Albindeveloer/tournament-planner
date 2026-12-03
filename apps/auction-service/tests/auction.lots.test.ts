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
const PARTICIPANT_ID = '00000000-0000-0000-0000-000000000010';
const PARTICIPANT_ID_2 = '00000000-0000-0000-0000-000000000011';
const TEAM_ID = '00000000-0000-0000-0000-000000000020';
const NONEXISTENT_ID = '00000000-0000-0000-0000-000000000099';

// ─── Helpers ─────────────────────────────────────────────────────────────────

async function addBidder(
  auctionId: string,
  captainId = USER_ID,
  teamId = TEAM_ID,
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

async function placeBid(
  auctionId: string,
  lotId: string,
  amount: number,
  captainId = USER_ID,
): Promise<void> {
  const response = await app.inject({
    method: 'POST',
    url: `/api/v1/auctions/${auctionId}/lots/${lotId}/bids`,
    headers: { 'x-user-id': captainId },
    payload: { amount },
  });
  expect(response.statusCode).toBe(201);
}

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

async function createLot(
  auctionId: string,
  roundId: string,
  participantId = PARTICIPANT_ID,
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

// ─── POST /api/v1/auctions/:id/rounds/:roundId/lots ──────────────────────────

describe('POST /api/v1/auctions/:id/rounds/:roundId/lots', () => {
  it('should create a lot and return 201 with the lot record', async () => {
    const auctionId = await createAuction();
    await setAuctionStatus(auctionId, 'READY');
    const roundId = await createRound(auctionId);

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/rounds/${roundId}/lots`,
      headers: { 'x-user-id': USER_ID },
      payload: { participant_id: PARTICIPANT_ID, starting_price: 10 },
    });

    expect(response.statusCode).toBe(201);
    const { lot } = response.json().data;
    expect(lot.id).toBeDefined();
    expect(lot.auction_round_id).toBe(roundId);
    expect(lot.participant_id).toBe(PARTICIPANT_ID);
    expect(lot.starting_price).toBe(10);
    expect(lot.status).toBe('PENDING');
    expect(lot.current_bid).toBeNull();
    expect(lot.winning_bid).toBeNull();
    expect(lot.ends_at).toBeNull();
  });

  it('should return 404 ROUND_NOT_FOUND for a non-existent round', async () => {
    const auctionId = await createAuction();

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/rounds/${NONEXISTENT_ID}/lots`,
      headers: { 'x-user-id': USER_ID },
      payload: { participant_id: PARTICIPANT_ID, starting_price: 10 },
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('ROUND_NOT_FOUND');
  });

  it('should return 404 ROUND_NOT_FOUND when round belongs to a different auction', async () => {
    const auctionId = await createAuction();
    await setAuctionStatus(auctionId, 'READY');
    const roundId = await createRound(auctionId);

    const otherAuctionId = await createAuction(OTHER_TOURNAMENT_ID);

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${otherAuctionId}/rounds/${roundId}/lots`,
      headers: { 'x-user-id': USER_ID },
      payload: { participant_id: PARTICIPANT_ID, starting_price: 10 },
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('ROUND_NOT_FOUND');
  });

  it('should return 409 INVALID_ROUND_STATUS when round is COMPLETED', async () => {
    const auctionId = await createAuction();
    await setAuctionStatus(auctionId, 'READY');
    const roundId = await createRound(auctionId);
    await pool.query(`UPDATE auction_rounds SET status = 'COMPLETED' WHERE id = $1`, [roundId]);

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/rounds/${roundId}/lots`,
      headers: { 'x-user-id': USER_ID },
      payload: { participant_id: PARTICIPANT_ID, starting_price: 10 },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('INVALID_ROUND_STATUS');
  });

  it('should return 409 PARTICIPANT_ALREADY_IN_ROUND for duplicate participant', async () => {
    const auctionId = await createAuction();
    await setAuctionStatus(auctionId, 'READY');
    const roundId = await createRound(auctionId);
    await createLot(auctionId, roundId, PARTICIPANT_ID);

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/rounds/${roundId}/lots`,
      headers: { 'x-user-id': USER_ID },
      payload: { participant_id: PARTICIPANT_ID, starting_price: 20 },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('PARTICIPANT_ALREADY_IN_ROUND');
  });

  it('should return 400 VALIDATION_ERROR for an invalid round UUID', async () => {
    const auctionId = await createAuction();

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/rounds/not-a-uuid/lots`,
      headers: { 'x-user-id': USER_ID },
      payload: { participant_id: PARTICIPANT_ID, starting_price: 10 },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe('VALIDATION_ERROR');
  });

  it('should return 401 UNAUTHORIZED when x-user-id header is missing', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${NONEXISTENT_ID}/rounds/${NONEXISTENT_ID}/lots`,
      payload: { participant_id: PARTICIPANT_ID, starting_price: 10 },
    });

    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe('UNAUTHORIZED');
  });
});

// ─── GET /api/v1/auctions/:id/rounds/:roundId/lots ───────────────────────────

describe('GET /api/v1/auctions/:id/rounds/:roundId/lots', () => {
  it('should return an empty list when no lots exist', async () => {
    const auctionId = await createAuction();
    await setAuctionStatus(auctionId, 'READY');
    const roundId = await createRound(auctionId);

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/auctions/${auctionId}/rounds/${roundId}/lots`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().data.lots).toEqual([]);
  });

  it('should return lots ordered by created_at ASC', async () => {
    const auctionId = await createAuction();
    await setAuctionStatus(auctionId, 'READY');
    const roundId = await createRound(auctionId);
    await createLot(auctionId, roundId, PARTICIPANT_ID);
    await createLot(auctionId, roundId, PARTICIPANT_ID_2);

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/auctions/${auctionId}/rounds/${roundId}/lots`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(200);
    const { lots } = response.json().data;
    expect(lots).toHaveLength(2);
    expect(lots[0].participant_id).toBe(PARTICIPANT_ID);
    expect(lots[1].participant_id).toBe(PARTICIPANT_ID_2);
  });

  it('should return 404 ROUND_NOT_FOUND for a non-existent round', async () => {
    const auctionId = await createAuction();

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/auctions/${auctionId}/rounds/${NONEXISTENT_ID}/lots`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('ROUND_NOT_FOUND');
  });
});

// ─── GET /api/v1/auctions/:id/rounds/:roundId/lots/:lotId ────────────────────

describe('GET /api/v1/auctions/:id/rounds/:roundId/lots/:lotId', () => {
  it('should return a lot by id', async () => {
    const auctionId = await createAuction();
    await setAuctionStatus(auctionId, 'READY');
    const roundId = await createRound(auctionId);
    const lotId = await createLot(auctionId, roundId);

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/auctions/${auctionId}/rounds/${roundId}/lots/${lotId}`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(200);
    const { lot } = response.json().data;
    expect(lot.id).toBe(lotId);
    expect(lot.auction_round_id).toBe(roundId);
  });

  it('should return 404 LOT_NOT_FOUND when lot does not exist', async () => {
    const auctionId = await createAuction();
    await setAuctionStatus(auctionId, 'READY');
    const roundId = await createRound(auctionId);

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/auctions/${auctionId}/rounds/${roundId}/lots/${NONEXISTENT_ID}`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('LOT_NOT_FOUND');
  });

  it('should return 404 LOT_NOT_FOUND when lot belongs to a different round', async () => {
    const auctionId = await createAuction();
    await setAuctionStatus(auctionId, 'READY');
    const roundId = await createRound(auctionId);
    const lotId = await createLot(auctionId, roundId);

    // second auction with its own round — lotId belongs to roundId, not round2Id
    const otherAuctionId = await createAuction(OTHER_TOURNAMENT_ID);
    await setAuctionStatus(otherAuctionId, 'READY');
    const otherRoundId = await createRound(otherAuctionId);

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/auctions/${otherAuctionId}/rounds/${otherRoundId}/lots/${lotId}`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('LOT_NOT_FOUND');
  });
});

// ─── POST /api/v1/auctions/:id/rounds/:roundId/lots/:lotId/open ──────────────

describe('POST .../lots/:lotId/open', () => {
  it('should transition a PENDING lot to LIVE and set ends_at', async () => {
    const auctionId = await createAuction();
    await setAuctionStatus(auctionId, 'READY');
    const roundId = await createRound(auctionId);
    const lotId = await createLot(auctionId, roundId);

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/rounds/${roundId}/lots/${lotId}/open`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(200);
    const { lot } = response.json().data;
    expect(lot.status).toBe('LIVE');
    expect(lot.ends_at).not.toBeNull();
  });

  it('should return 409 LOT_ALREADY_LIVE when another lot is already LIVE in the same auction', async () => {
    const auctionId = await createAuction();
    await setAuctionStatus(auctionId, 'READY');
    const roundId = await createRound(auctionId);
    const lotId1 = await createLot(auctionId, roundId, PARTICIPANT_ID);
    const lotId2 = await createLot(auctionId, roundId, PARTICIPANT_ID_2);

    // Open the first lot
    const openResponse = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/rounds/${roundId}/lots/${lotId1}/open`,
      headers: { 'x-user-id': USER_ID },
    });
    expect(openResponse.statusCode).toBe(200);

    // Attempting to open a second lot must fail
    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/rounds/${roundId}/lots/${lotId2}/open`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('LOT_ALREADY_LIVE');
  });

  it('should return 409 INVALID_LOT_STATUS when lot is not PENDING', async () => {
    const auctionId = await createAuction();
    await setAuctionStatus(auctionId, 'READY');
    const roundId = await createRound(auctionId);
    const lotId = await createLot(auctionId, roundId);
    await pool.query(`UPDATE auction_lots SET status = 'UNSOLD' WHERE id = $1`, [lotId]);

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/rounds/${roundId}/lots/${lotId}/open`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('INVALID_LOT_STATUS');
  });

  it('should return 404 LOT_NOT_FOUND for a non-existent lot', async () => {
    const auctionId = await createAuction();
    await setAuctionStatus(auctionId, 'READY');
    const roundId = await createRound(auctionId);

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/rounds/${roundId}/lots/${NONEXISTENT_ID}/open`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('LOT_NOT_FOUND');
  });
});

// ─── POST /api/v1/auctions/:id/rounds/:roundId/lots/:lotId/close ─────────────

describe('POST .../lots/:lotId/close', () => {
  it('should transition a LIVE lot to UNSOLD and return 200', async () => {
    const auctionId = await createAuction();
    await setAuctionStatus(auctionId, 'READY');
    const roundId = await createRound(auctionId);
    const lotId = await createLot(auctionId, roundId);

    // Open it first
    await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/rounds/${roundId}/lots/${lotId}/open`,
      headers: { 'x-user-id': USER_ID },
    });

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/rounds/${roundId}/lots/${lotId}/close`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(200);
    const { lot } = response.json().data;
    expect(lot.status).toBe('UNSOLD');
  });

  it('should return 409 INVALID_LOT_STATUS when lot is not LIVE', async () => {
    const auctionId = await createAuction();
    await setAuctionStatus(auctionId, 'READY');
    const roundId = await createRound(auctionId);
    const lotId = await createLot(auctionId, roundId);
    // lot is PENDING — not LIVE

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/rounds/${roundId}/lots/${lotId}/close`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe('INVALID_LOT_STATUS');
  });

  it('should return 404 LOT_NOT_FOUND for a non-existent lot', async () => {
    const auctionId = await createAuction();
    await setAuctionStatus(auctionId, 'READY');
    const roundId = await createRound(auctionId);

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/rounds/${roundId}/lots/${NONEXISTENT_ID}/close`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe('LOT_NOT_FOUND');
  });

  it('should mark lot as SOLD and populate winning_bid/winning_bidder_id when a bid was placed', async () => {
    const auctionId = await createAuction();
    await addBidder(auctionId);
    await setAuctionStatus(auctionId, 'READY');
    const roundId = await createRound(auctionId);
    const lotId = await createLot(auctionId, roundId, PARTICIPANT_ID, 10);

    await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/rounds/${roundId}/lots/${lotId}/open`,
      headers: { 'x-user-id': USER_ID },
    });
    await placeBid(auctionId, lotId, 10);

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/rounds/${roundId}/lots/${lotId}/close`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(response.statusCode).toBe(200);
    const { lot } = response.json().data;
    expect(lot.status).toBe('SOLD');
    expect(lot.winning_bid).toBe(10);
    expect(lot.winning_bidder_id).not.toBeNull();
  });

  it('should deduct the winning bid from the winning bidder budget_remaining on sale', async () => {
    const auctionId = await createAuction();
    const bidderId = await addBidder(auctionId, USER_ID, TEAM_ID, 100);
    await setAuctionStatus(auctionId, 'READY');
    const roundId = await createRound(auctionId);
    const lotId = await createLot(auctionId, roundId, PARTICIPANT_ID, 10);

    await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/rounds/${roundId}/lots/${lotId}/open`,
      headers: { 'x-user-id': USER_ID },
    });
    await placeBid(auctionId, lotId, 25);

    await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/rounds/${roundId}/lots/${lotId}/close`,
      headers: { 'x-user-id': USER_ID },
    });

    const { rows } = await pool.query<{ budget_remaining: string }>(
      `SELECT budget_remaining FROM auction_bidders WHERE id = $1`,
      [bidderId],
    );
    expect(parseFloat(rows[0]!.budget_remaining)).toBe(75);
  });

  it('should create an AUCTION allocation record on sale', async () => {
    const auctionId = await createAuction();
    await addBidder(auctionId);
    await setAuctionStatus(auctionId, 'READY');
    const roundId = await createRound(auctionId);
    const lotId = await createLot(auctionId, roundId, PARTICIPANT_ID, 10);

    await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/rounds/${roundId}/lots/${lotId}/open`,
      headers: { 'x-user-id': USER_ID },
    });
    await placeBid(auctionId, lotId, 10);

    await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/rounds/${roundId}/lots/${lotId}/close`,
      headers: { 'x-user-id': USER_ID },
    });

    const { rows } = await pool.query<{ allocation_type: string; participant_id: string }>(
      `SELECT allocation_type, participant_id FROM allocations WHERE auction_lot_id = $1`,
      [lotId],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]!.allocation_type).toBe('AUCTION');
    expect(rows[0]!.participant_id).toBe(PARTICIPANT_ID);
  });
});
