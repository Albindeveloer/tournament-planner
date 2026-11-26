import { FastifyReply, FastifyRequest } from 'fastify';
import { auctionBidderService, AddBidderInput } from './auction-bidder.service.js';
import { AppError } from '../../middleware/app-error.js';

type AuctionIdParams = { Params: { id: string } };
type AddBidderRequest = { Params: { id: string }; Body: AddBidderInput };

function getUserId(request: FastifyRequest): string {
  const userId = request.headers['x-user-id'];
  if (!userId || typeof userId !== 'string') {
    throw new AppError('UNAUTHORIZED', 401, 'Authentication required');
  }
  return userId;
}

export const addBidderHandler = async (
  request: FastifyRequest<AddBidderRequest>,
  reply: FastifyReply,
): Promise<void> => {
  getUserId(request);
  const bidder = await auctionBidderService.addBidder(request.params.id, request.body);
  await reply.status(201).send({ data: { bidder } });
};

export const listBiddersHandler = async (
  request: FastifyRequest<AuctionIdParams>,
  reply: FastifyReply,
): Promise<void> => {
  getUserId(request);
  const bidders = await auctionBidderService.listBidders(request.params.id);
  await reply.status(200).send({ data: { bidders } });
};
