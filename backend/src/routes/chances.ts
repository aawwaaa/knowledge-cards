import { Hono } from 'hono';
import { validate } from '../middleware/validate.js';
import { rateLimiter } from '../middleware/rate-limiter.js';
import { HTTPError } from '../middleware/error-handler.js';
import { config } from '../config.js';
import { claimSchema } from '../types/index.js';
import { claimChances } from '../services/chance-service.js';
import type { ClaimRequest } from '../types/index.js';

type Variables = {
  validated: unknown;
};

const router = new Hono<{ Variables: Variables }>();

router.post('/chances/claim',
  validate(claimSchema),
  rateLimiter({ ...config.rateLimit.claimChance, whitelist: config.rateLimitWhitelist }),
  async (c) => {
    const data = c.get('validated') as ClaimRequest;
    const result = claimChances(data.identity);

    if (result.chances.length === 0) {
      throw new HTTPError(404, 'NO_CHANCES', 'No draw chances available');
    }

    return c.json(result);
  },
);

export { router as chanceRoutes };
