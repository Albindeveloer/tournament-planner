import { FastifyReply, FastifyRequest } from 'fastify';
import { auctionLotService } from './auction-lot.service.js';
import { AppError } from '../../middleware/app-error.js';

type RoundParams = { Params: { id: string; roundId: string } };
type LotParams = { Params: { id: string; roundId: string; lotId: string } };
type CreateLotBody = { Body: { participant_id: string; starting_price: number } };

function getUserId(request: FastifyRequest): string {
  const userId = request.headers['x-user-id'];
  if (!userId || typeof userId !== 'string') {
    throw new AppError('UNAUTHORIZED', 401, 'Authentication required');
  }
  return userId;
}

export const createLotHandler = async (
  request: FastifyRequest<RoundParams & CreateLotBody>,
  reply: FastifyReply,
): Promise<void> => {
  getUserId(request);
  const lot = await auctionLotService.createLot(
    request.params.id,
    request.params.roundId,
    request.body,
  );
  await reply.status(201).send({ data: { lot } });
};

export const listLotsHandler = async (
  request: FastifyRequest<RoundParams>,
  reply: FastifyReply,
): Promise<void> => {
  getUserId(request);
  const lots = await auctionLotService.listLots(request.params.id, request.params.roundId);
  await reply.status(200).send({ data: { lots } });
};

export const getLotHandler = async (
  request: FastifyRequest<LotParams>,
  reply: FastifyReply,
): Promise<void> => {
  getUserId(request);
  const lot = await auctionLotService.getLot(
    request.params.id,
    request.params.roundId,
    request.params.lotId,
  );
  await reply.status(200).send({ data: { lot } });
};

export const openLotHandler = async (
  request: FastifyRequest<LotParams>,
  reply: FastifyReply,
): Promise<void> => {
  getUserId(request);
  const lot = await auctionLotService.openLot(
    request.params.id,
    request.params.roundId,
    request.params.lotId,
  );
  await reply.status(200).send({ data: { lot } });
};

export const closeLotHandler = async (
  request: FastifyRequest<LotParams>,
  reply: FastifyReply,
): Promise<void> => {
  getUserId(request);
  const lot = await auctionLotService.closeLot(
    request.params.id,
    request.params.roundId,
    request.params.lotId,
  );
  await reply.status(200).send({ data: { lot } });
};
