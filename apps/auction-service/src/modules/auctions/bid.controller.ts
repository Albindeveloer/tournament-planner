import { FastifyReply, FastifyRequest } from 'fastify';
import { bidService } from './bid.service.js';
import { AppError } from '../../middleware/app-error.js';

type BidParams = { Params: { id: string; lotId: string } };
type PlaceBidBody = { Body: { amount: number } };

function getUserId(request: FastifyRequest): string {
  const userId = request.headers['x-user-id'];
  if (!userId || typeof userId !== 'string') {
    throw new AppError('UNAUTHORIZED', 401, 'Authentication required');
  }
  return userId;
}

export const placeBidHandler = async (
  request: FastifyRequest<BidParams & PlaceBidBody>,
  reply: FastifyReply,
): Promise<void> => {
  const captainId = getUserId(request);
  const bid = await bidService.placeBid(
    request.params.id,
    request.params.lotId,
    captainId,
    request.body.amount,
  );
  await reply.status(201).send({ data: { bid } });
};
