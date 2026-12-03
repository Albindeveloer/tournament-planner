import { FastifyReply, FastifyRequest } from 'fastify';
import { auctionRoundService } from './auction-round.service.js';
import { AppError } from '../../middleware/app-error.js';

type AuctionIdParams = { Params: { id: string } };
type RoundParams = { Params: { id: string; roundId: string } };

function getUserId(request: FastifyRequest): string {
  const userId = request.headers['x-user-id'];
  if (!userId || typeof userId !== 'string') {
    throw new AppError('UNAUTHORIZED', 401, 'Authentication required');
  }
  return userId;
}

export const createRoundHandler = async (
  request: FastifyRequest<AuctionIdParams>,
  reply: FastifyReply,
): Promise<void> => {
  getUserId(request);
  const round = await auctionRoundService.createRound(request.params.id);
  await reply.status(201).send({ data: { round } });
};

export const listRoundsHandler = async (
  request: FastifyRequest<AuctionIdParams>,
  reply: FastifyReply,
): Promise<void> => {
  getUserId(request);
  const rounds = await auctionRoundService.listRounds(request.params.id);
  await reply.status(200).send({ data: { rounds } });
};

export const getRoundHandler = async (
  request: FastifyRequest<RoundParams>,
  reply: FastifyReply,
): Promise<void> => {
  getUserId(request);
  const round = await auctionRoundService.getRound(request.params.id, request.params.roundId);
  await reply.status(200).send({ data: { round } });
};
