import amqplib, { Channel, ChannelModel } from 'amqplib';
import { env } from '../../config/env.js';

export const EXCHANGE = 'tournament.events';

let model: ChannelModel | null = null;
let channel: Channel | null = null;

export async function connectRabbitMQ(): Promise<void> {
  model = await amqplib.connect(env.rabbitmqUrl);
  channel = await model.createChannel();
  await channel.assertExchange(EXCHANGE, 'topic', { durable: true });
}

export async function closeRabbitMQ(): Promise<void> {
  try {
    await channel?.close();
    await model?.close();
  } finally {
    channel = null;
    model = null;
  }
}

export function getChannel(): Channel | null {
  return channel;
}
