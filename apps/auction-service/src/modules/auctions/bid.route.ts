import { FastifyInstance } from 'fastify';
import { placeBidHandler } from './bid.controller.js';

const uuidParam = { type: 'string', format: 'uuid' };

export const bidRoutes = async (app: FastifyInstance): Promise<void> => {
  app.post(
    '/:id/lots/:lotId/bids',
    {
      schema: {
        params: {
          type: 'object',
          required: ['id', 'lotId'],
          properties: {
            id: uuidParam,
            lotId: uuidParam,
          },
        },
        body: {
          type: 'object',
          required: ['amount'],
          additionalProperties: false,
          properties: {
            amount: { type: 'number', exclusiveMinimum: 0 },
          },
        },
      },
    },
    placeBidHandler,
  );
};
