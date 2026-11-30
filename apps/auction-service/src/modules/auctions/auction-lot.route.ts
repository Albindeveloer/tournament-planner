import { FastifyInstance } from 'fastify';
import {
  createLotHandler,
  listLotsHandler,
  getLotHandler,
  openLotHandler,
  closeLotHandler,
} from './auction-lot.controller.js';

const uuidParam = { type: 'string', format: 'uuid' };

const roundParams = {
  type: 'object',
  required: ['id', 'roundId'],
  properties: {
    id: uuidParam,
    roundId: uuidParam,
  },
};

const lotParams = {
  type: 'object',
  required: ['id', 'roundId', 'lotId'],
  properties: {
    id: uuidParam,
    roundId: uuidParam,
    lotId: uuidParam,
  },
};

export const auctionLotRoutes = async (app: FastifyInstance): Promise<void> => {
  app.post(
    '/:id/rounds/:roundId/lots',
    {
      schema: {
        params: roundParams,
        body: {
          type: 'object',
          required: ['participant_id', 'starting_price'],
          additionalProperties: false,
          properties: {
            participant_id: uuidParam,
            starting_price: { type: 'number', minimum: 0 },
          },
        },
      },
    },
    createLotHandler,
  );

  app.get(
    '/:id/rounds/:roundId/lots',
    {
      schema: {
        params: roundParams,
      },
    },
    listLotsHandler,
  );

  app.get(
    '/:id/rounds/:roundId/lots/:lotId',
    {
      schema: {
        params: lotParams,
      },
    },
    getLotHandler,
  );

  app.post(
    '/:id/rounds/:roundId/lots/:lotId/open',
    {
      schema: {
        params: lotParams,
      },
    },
    openLotHandler,
  );

  app.post(
    '/:id/rounds/:roundId/lots/:lotId/close',
    {
      schema: {
        params: lotParams,
      },
    },
    closeLotHandler,
  );
};
