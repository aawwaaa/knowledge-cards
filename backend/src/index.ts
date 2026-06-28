import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { pinoLogger } from './middleware/logger.js';
import { errorHandler } from './middleware/error-handler.js';
import { rateLimiter } from './middleware/rate-limiter.js';
import { initDatabase, closeDatabase } from './db/connection.js';
import { initSchema } from './db/schema.js';
import { initServerKey } from './crypto/keys.js';
import { config } from './config.js';
import { cardRoutes } from './routes/cards.js';
import { chanceRoutes } from './routes/chances.js';
import { drawRoutes } from './routes/draw.js';
import { commentRoutes } from './routes/comments.js';

const app = new Hono();

// Global error handler (must be first)
app.onError(errorHandler);

// Logging
app.use('*', pinoLogger);

// Global rate limiter (catch-all)
app.use('*', rateLimiter(config.rateLimit.global));

// Routes
app.route('/api/v1', cardRoutes);
app.route('/api/v1', chanceRoutes);
app.route('/api/v1', drawRoutes);
app.route('/api/v1', commentRoutes);

// Initialize services
initDatabase();
initSchema();
initServerKey();

console.log(`Server starting on port ${config.port}`);
serve({ fetch: app.fetch, port: config.port });

// Graceful shutdown
process.on('SIGINT', () => {
  console.log('Shutting down...');
  closeDatabase();
  process.exit(0);
});

process.on('SIGTERM', () => {
  console.log('Shutting down...');
  closeDatabase();
  process.exit(0);
});

export default app;
