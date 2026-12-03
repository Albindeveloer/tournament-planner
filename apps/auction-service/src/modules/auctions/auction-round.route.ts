import { FastifyInstance } from 'fastify';
import {
  createRoundHandler,
  listRoundsHandler,
  getRoundHandler,
} from './auction-round.controller.js';

const uuidParam = { type: 'string', format: 'uuid' };

export const auctionRoundRoutes = async (app: FastifyInstance): Promise<void> => {
  app.post(
    '/:id/rounds',
    {
      schema: {
        params: {
          type: 'object',
          required: ['id'],
          properties: { id: uuidParam },
        },
      },
    },
    createRoundHandler,
  );

  app.get(
    '/:id/rounds',
    {
      schema: {
        params: {
          type: 'object',
          required: ['id'],
          properties: { id: uuidParam },
        },
      },
    },
    listRoundsHandler,
  );

  app.get(
    '/:id/rounds/:roundId',
    {
      schema: {
        params: {
          type: 'object',
          required: ['id', 'roundId'],
          properties: {
            id: uuidParam,
            roundId: uuidParam,
          },
        },
      },
    },
    getRoundHandler,
  );
};
