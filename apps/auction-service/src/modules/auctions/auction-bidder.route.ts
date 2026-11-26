import { FastifyInstance } from 'fastify';
import { addBidderHandler, listBiddersHandler } from './auction-bidder.controller.js';

const uuidParam = { type: 'string', format: 'uuid' };

export const auctionBidderRoutes = async (app: FastifyInstance): Promise<void> => {
  app.post(
    '/:id/bidders',
    {
      schema: {
        params: {
          type: 'object',
          required: ['id'],
          properties: { id: uuidParam },
        },
        body: {
          type: 'object',
          required: ['team_id', 'captain_id', 'budget'],
          additionalProperties: false,
          properties: {
            team_id: uuidParam,
            captain_id: uuidParam,
            budget: { type: 'number', exclusiveMinimum: 0 },
          },
        },
      },
    },
    addBidderHandler,
  );

  app.get(
    '/:id/bidders',
    {
      schema: {
        params: {
          type: 'object',
          required: ['id'],
          properties: { id: uuidParam },
        },
      },
    },
    listBiddersHandler,
  );
};
