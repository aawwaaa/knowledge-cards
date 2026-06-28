import { Hono } from 'hono';
import { validate } from '../middleware/validate.js';
import { rateLimiter } from '../middleware/rate-limiter.js';
import { HTTPError } from '../middleware/error-handler.js';
import { config } from '../config.js';
import { cardCreateSchema } from '../types/index.js';
import { createCard, getCardByPublicKey, verifyCardAccess, toCardResponse, listPublicCards } from '../services/card-service.js';
import type { CardCreateRequest } from '../types/index.js';

const PUBLIC_KEY_REGEX = /^[A-Za-z0-9_-]{44}$/;

type Variables = {
  validated: unknown;
};

const router = new Hono<{ Variables: Variables }>();

router.get('/cards/public', async (c) => {
  const limitParam = c.req.query('limit');
  const offsetParam = c.req.query('offset');
  const limit = limitParam ? parseInt(limitParam, 10) : 20;
  const offset = offsetParam ? parseInt(offsetParam, 10) : 0;

  if (Number.isNaN(limit) || limit < 1 || limit > 100) {
    throw new HTTPError(400, 'INVALID_LIMIT', 'Limit must be a number between 1 and 100');
  }
  if (Number.isNaN(offset) || offset < 0) {
    throw new HTTPError(400, 'INVALID_OFFSET', 'Offset must be a non-negative number');
  }

  const cards = listPublicCards(limit, offset);
  return c.json({ cards });
});

router.post('/cards',
  validate(cardCreateSchema),
  rateLimiter({ ...config.rateLimit.createCard, whitelist: config.rateLimitWhitelist }),
  async (c) => {
    const data = c.get('validated') as CardCreateRequest;
    const result = createCard(data);
    return c.json(result, 201);
  },
);

router.get('/cards/:publicKey', async (c) => {
  const publicKey = c.req.param('publicKey')!;

  if (publicKey.length !== 44 || !PUBLIC_KEY_REGEX.test(publicKey)) {
    throw new HTTPError(400, 'INVALID_PUBLIC_KEY', 'Public key must be 44 characters (base64url)');
  }

  const card = getCardByPublicKey(publicKey);
  if (!card) {
    throw new HTTPError(404, 'CARD_NOT_FOUND', 'Card not found');
  }

  if (card.is_public === 1) {
    return c.json(toCardResponse(card));
  }

  const identity = c.req.header('X-Identity');
  const role = c.req.header('X-Role');
  const signature = c.req.header('X-Signature');

  if (!identity || !role || !signature) {
    throw new HTTPError(401, 'MISSING_AUTH', 'Authentication headers required for non-public cards');
  }

  const authorized = verifyCardAccess(card, identity, role, signature);
  if (!authorized) {
    throw new HTTPError(403, 'FORBIDDEN', 'Access denied');
  }

  return c.json(toCardResponse(card));
});

export { router as cardRoutes };
