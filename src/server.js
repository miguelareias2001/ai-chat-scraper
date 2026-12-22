import { once } from 'node:events';
import express from 'express';
import { config } from './config/index.js';
import { logger } from './utils/logger.js';
import { errorHandler } from './middleware/errorHandler.js';
import { createScrapeRouter } from './routes/scrape.js';
import { providers } from './providers/index.js';
import { scrapePrompts } from './crawler/scrapePrompts.js';

/**
 * @param {Object} [deps]
 * @param {Function} [deps.scrape] - Runs the prompts; the tests replace it
 */
export function createApp({ scrape = scrapePrompts } = {}) {
  const app = express();

  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  app.use((req, res, next) => {
    logger.info(`${req.method} ${req.path}`);
    next();
  });

  app.use('/api/v1/scrape', createScrapeRouter(scrape));

  app.get('/health', (req, res) => {
    res.json({
      status: 'healthy',
      timestamp: new Date().toISOString()
    });
  });

  app.get('/', (req, res) => {
    res.json({
      name: 'AI Chat Scraper API',
      version: '1.0.0',
      endpoints: {
        scrape: Object.keys(providers).map(provider => `POST /api/v1/scrape/${provider}`),
        health: 'GET /health'
      }
    });
  });

  app.use((req, res) => {
    res.status(404).json({
      success: false,
      error: 'Endpoint not found'
    });
  });

  app.use(errorHandler);

  return app;
}

export async function startServer() {
  logger.info('Initializing AI Chat Scraper...');

  const { port, env } = config.server;
  const server = createApp().listen(port);
  // Rejects when the port cannot be opened, e.g. EADDRINUSE
  await once(server, 'listening');

  logger.info(`AI Chat Scraper running on http://localhost:${port}`);
  logger.info(`Environment: ${env}`);
  logger.info(`Endpoints:`);
  for (const provider of Object.keys(providers)) {
    logger.info(`  POST http://localhost:${port}/api/v1/scrape/${provider}`);
  }
  logger.info(`  GET  http://localhost:${port}/health`);

  const shutdown = (signal) => {
    logger.info(`Received ${signal}, shutting down...`);
    server.close(() => {
      logger.info('Server closed');
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}
