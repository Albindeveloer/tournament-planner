import { getChannel, EXCHANGE } from './rabbitmq.js';

export type PlayerAllocatedEvent = {
  event: 'PlayerAllocated';
  auction_id: string;
  tournament_id: string;
  participant_id: string;
  team_id: string;
  allocation_type: 'AUCTION' | 'AUTO_ALLOCATION';
  winning_bid: number | null;
};

export type AuctionCompletedEvent = {
  event: 'AuctionCompleted';
  auction_id: string;
  tournament_id: string;
};

export type AuctionEvent = PlayerAllocatedEvent | AuctionCompletedEvent;

const ROUTING_KEYS: Record<AuctionEvent['event'], string> = {
  PlayerAllocated: 'auction.player.allocated',
  AuctionCompleted: 'auction.completed',
};

export function publishEvent(event: AuctionEvent): void {
  const ch = getChannel();
  if (!ch) {
    // No channel — either not started or test environment; skip silently
    return;
  }
  try {
    ch.publish(
      EXCHANGE,
      ROUTING_KEYS[event.event],
      Buffer.from(JSON.stringify(event)),
      { persistent: true },
    );
  } catch (err) {
    console.error('[publisher] Failed to publish event:', event.event, err);
  }
}
