import { Hono } from 'hono';
import { validate } from '../middleware/validate.js';
import { rateLimiter } from '../middleware/rate-limiter.js';
import { config } from '../config.js';
import { drawSchema } from '../types/index.js';
import { drawCard } from '../services/draw-service.js';
import type { DrawRequest } from '../types/index.js';

type Variables = {
  validated: unknown;
};

const router = new Hono<{ Variables: Variables }>();

router.post('/draw',
  validate(drawSchema),
  rateLimiter({ ...config.rateLimit.draw, whitelist: config.rateLimitWhitelist }),
  async (c) => {
    const data = c.get('validated') as DrawRequest;
    const result = drawCard(data);
    return c.json(result);
  },
);

export { router as drawRoutes };
