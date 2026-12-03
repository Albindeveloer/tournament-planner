import { vi, beforeAll, afterAll, beforeEach, describe, expect, it } from 'vitest';

// Mock publisher before any module loads — vitest hoists this above imports
vi.mock('../src/infrastructure/messaging/publisher.js', () => ({
  publishEvent: vi.fn(),
}));

import { buildApp } from '../src/app.js';
import { pool } from '../src/infrastructure/database/postgres.js';
import * as publisher from '../src/infrastructure/messaging/publisher.js';

const app = buildApp();

beforeAll(async () => {
  await app.ready();
});

beforeEach(async () => {
  await pool.query('DELETE FROM bids; DELETE FROM allocations; DELETE FROM auctions;');
  vi.clearAllMocks();
});

afterAll(async () => {
  await app.close();
  await pool.end();
});

const USER_ID = '00000000-0000-0000-0000-000000000001';
const CAPTAIN_ID_A = '00000000-0000-0000-0000-000000000002';
const TOURNAMENT_ID = '00000000-0000-0000-0000-000000000010';
const TEAM_ID_A = '00000000-0000-0000-0000-000000000020';
const TEAM_ID_B = '00000000-0000-0000-0000-000000000021';
const PARTICIPANT_ID_1 = '00000000-0000-0000-0000-000000000030';
const PARTICIPANT_ID_2 = '00000000-0000-0000-0000-000000000031';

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
): Promise<void> {
  const response = await app.inject({
    method: 'POST',
    url: `/api/v1/auctions/${auctionId}/bidders`,
    headers: { 'x-user-id': USER_ID },
    payload: { team_id: teamId, captain_id: captainId, budget },
  });
  expect(response.statusCode).toBe(201);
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

async function placeBid(
  auctionId: string,
  lotId: string,
  captainId: string,
  amount: number,
): Promise<void> {
  const response = await app.inject({
    method: 'POST',
    url: `/api/v1/auctions/${auctionId}/lots/${lotId}/bids`,
    headers: { 'x-user-id': captainId },
    payload: { amount },
  });
  expect(response.statusCode).toBe(201);
}

async function closeLot(auctionId: string, roundId: string, lotId: string): Promise<void> {
  const response = await app.inject({
    method: 'POST',
    url: `/api/v1/auctions/${auctionId}/rounds/${roundId}/lots/${lotId}/close`,
    headers: { 'x-user-id': USER_ID },
  });
  expect(response.statusCode).toBe(200);
}

// ─── PlayerAllocated — SOLD path (closeLot) ──────────────────────────────────

describe('PlayerAllocated event on lot close (SOLD)', () => {
  it('should publish PlayerAllocated when a lot is closed with a winning bid', async () => {
    const auctionId = await createAuction();
    await addBidder(auctionId, CAPTAIN_ID_A, TEAM_ID_A, 100);
    await setAuctionStatus(auctionId, 'IN_PROGRESS');
    const roundId = await createRound(auctionId);
    const lotId = await createLot(auctionId, roundId, PARTICIPANT_ID_1, 10);
    await openLot(auctionId, roundId, lotId);
    await placeBid(auctionId, lotId, CAPTAIN_ID_A, 25);
    await closeLot(auctionId, roundId, lotId);

    expect(publisher.publishEvent).toHaveBeenCalledOnce();
    expect(publisher.publishEvent).toHaveBeenCalledWith({
      event: 'PlayerAllocated',
      auction_id: auctionId,
      tournament_id: TOURNAMENT_ID,
      participant_id: PARTICIPANT_ID_1,
      team_id: TEAM_ID_A,
      allocation_type: 'AUCTION',
      winning_bid: 25,
    });
  });

  it('should NOT publish PlayerAllocated when a lot is closed with no bid (UNSOLD)', async () => {
    const auctionId = await createAuction();
    await addBidder(auctionId, CAPTAIN_ID_A, TEAM_ID_A, 100);
    await setAuctionStatus(auctionId, 'IN_PROGRESS');
    const roundId = await createRound(auctionId);
    const lotId = await createLot(auctionId, roundId, PARTICIPANT_ID_1);
    await openLot(auctionId, roundId, lotId);
    await closeLot(auctionId, roundId, lotId); // no bid placed → UNSOLD

    expect(publisher.publishEvent).not.toHaveBeenCalled();
  });
});

// ─── PlayerAllocated — AUTO_ALLOCATION path (autoAllocate) ───────────────────

describe('PlayerAllocated event on auto-allocate', () => {
  it('should publish PlayerAllocated for each auto-allocated lot', async () => {
    const auctionId = await createAuction();
    await addBidder(auctionId, USER_ID, TEAM_ID_A, 100);
    await addBidder(auctionId, CAPTAIN_ID_A, TEAM_ID_B, 50);
    await setAuctionStatus(auctionId, 'IN_PROGRESS');
    const roundId = await createRound(auctionId);

    const lotId1 = await createLot(auctionId, roundId, PARTICIPANT_ID_1);
    await openLot(auctionId, roundId, lotId1);
    await closeLot(auctionId, roundId, lotId1); // UNSOLD

    const lotId2 = await createLot(auctionId, roundId, PARTICIPANT_ID_2);
    await openLot(auctionId, roundId, lotId2);
    await closeLot(auctionId, roundId, lotId2); // UNSOLD

    // Clear calls from closeLot (none expected, but clear to be safe)
    vi.clearAllMocks();

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/auto-allocate`,
      headers: { 'x-user-id': USER_ID },
    });
    expect(response.statusCode).toBe(200);

    expect(publisher.publishEvent).toHaveBeenCalledTimes(2);

    const calls = vi.mocked(publisher.publishEvent).mock.calls.map(([e]) => e);
    const events = calls as Array<{ event: string; participant_id: string; allocation_type: string; winning_bid: unknown; tournament_id: string; auction_id: string }>;

    for (const e of events) {
      expect(e.event).toBe('PlayerAllocated');
      expect(e.auction_id).toBe(auctionId);
      expect(e.tournament_id).toBe(TOURNAMENT_ID);
      expect(e.allocation_type).toBe('AUTO_ALLOCATION');
      expect(e.winning_bid).toBeNull();
    }

    const participantIds = events.map((e) => e.participant_id).sort();
    expect(participantIds).toEqual([PARTICIPANT_ID_1, PARTICIPANT_ID_2].sort());
  });

  it('should publish no events when there are no UNSOLD lots', async () => {
    const auctionId = await createAuction();
    await addBidder(auctionId, USER_ID, TEAM_ID_A, 100);
    await setAuctionStatus(auctionId, 'IN_PROGRESS');
    // No lots

    await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/auto-allocate`,
      headers: { 'x-user-id': USER_ID },
    });

    expect(publisher.publishEvent).not.toHaveBeenCalled();
  });
});

// ─── AuctionCompleted event ───────────────────────────────────────────────────

describe('AuctionCompleted event on complete', () => {
  it('should publish AuctionCompleted when auction transitions to COMPLETED', async () => {
    const auctionId = await createAuction();
    await addBidder(auctionId, USER_ID, TEAM_ID_A, 100);
    await setAuctionStatus(auctionId, 'IN_PROGRESS');
    // No lots — completeAuction succeeds immediately with no active lots

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/complete`,
      headers: { 'x-user-id': USER_ID },
    });
    expect(response.statusCode).toBe(200);

    expect(publisher.publishEvent).toHaveBeenCalledOnce();
    expect(publisher.publishEvent).toHaveBeenCalledWith({
      event: 'AuctionCompleted',
      auction_id: auctionId,
      tournament_id: TOURNAMENT_ID,
    });
  });

  it('should NOT publish AuctionCompleted when completeAuction is rejected (ACTIVE_LOTS_REMAINING)', async () => {
    const auctionId = await createAuction();
    await addBidder(auctionId, USER_ID, TEAM_ID_A, 100);
    await setAuctionStatus(auctionId, 'IN_PROGRESS');
    const roundId = await createRound(auctionId);
    await createLot(auctionId, roundId, PARTICIPANT_ID_1); // stays PENDING → blocks complete

    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/auctions/${auctionId}/complete`,
      headers: { 'x-user-id': USER_ID },
    });
    expect(response.statusCode).toBe(409);

    expect(publisher.publishEvent).not.toHaveBeenCalled();
  });
});
