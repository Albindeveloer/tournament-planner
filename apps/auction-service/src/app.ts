import Fastify from 'fastify';
import { registerErrorHandler } from './middleware/error-handler.js';
import { auctionRoutes } from './modules/auctions/auction.route.js';
import { auctionRoundRoutes } from './modules/auctions/auction-round.route.js';
import { auctionBidderRoutes } from './modules/auctions/auction-bidder.route.js';
import { auctionLotRoutes } from './modules/auctions/auction-lot.route.js';
import { bidRoutes } from './modules/auctions/bid.route.js';

export const buildApp = () => {
  const app = Fastify({
    logger: true,
    ajv: {
      customOptions: {
        removeAdditional: false,
      },
    },
  });

  registerErrorHandler(app);

  app.register(auctionRoutes, { prefix: '/api/v1/auctions' });
  app.register(auctionRoundRoutes, { prefix: '/api/v1/auctions' });
  app.register(auctionBidderRoutes, { prefix: '/api/v1/auctions' });
  app.register(auctionLotRoutes, { prefix: '/api/v1/auctions' });
  app.register(bidRoutes, { prefix: '/api/v1/auctions' });

  app.get('/health', async (_request, _reply) => {
    return {
      data: {
        service: 'auction-service',
        status: 'ok',
      },
    };
  });

  return app;
};
