import { Hono } from 'hono';
import { validate } from '../middleware/validate.js';
import { rateLimiter } from '../middleware/rate-limiter.js';
import { HTTPError } from '../middleware/error-handler.js';
import { config } from '../config.js';
import { commentCreateSchema } from '../types/index.js';
import { createComment, getComments } from '../services/comment-service.js';
import type { CommentCreateRequest } from '../types/index.js';

const PUBLIC_KEY_REGEX = /^[A-Za-z0-9_-]{44}$/;

type Variables = {
  validated: unknown;
};

const router = new Hono<{ Variables: Variables }>();

router.post('/cards/:publicKey/comments',
  validate(commentCreateSchema),
  rateLimiter({ ...config.rateLimit.createComment, whitelist: config.rateLimitWhitelist }),
  async (c) => {
    const publicKey = c.req.param('publicKey')!;

    if (publicKey.length !== 44 || !PUBLIC_KEY_REGEX.test(publicKey)) {
      throw new HTTPError(400, 'INVALID_PUBLIC_KEY', 'Public key must be 44 characters (base64url)');
    }

    const identity = c.req.header('X-Identity');
    const role = c.req.header('X-Role');
    const signature = c.req.header('X-Signature');

    if (!identity || !role || !signature) {
      throw new HTTPError(401, 'MISSING_AUTH', 'Authentication headers required');
    }

    if (role !== 'uploader' && role !== 'visitor') {
      throw new HTTPError(400, 'INVALID_ROLE', 'Role must be "uploader" or "visitor"');
    }

    if (identity.length !== 44) {
      throw new HTTPError(400, 'INVALID_IDENTITY', 'Identity must be 44 characters');
    }

    const data = c.get('validated') as CommentCreateRequest;
    const result = createComment(publicKey, data, identity, role, signature);
    return c.json(result, 201);
  },
);

router.get('/cards/:publicKey/comments', async (c) => {
  const publicKey = c.req.param('publicKey')!;

  if (publicKey.length !== 44 || !PUBLIC_KEY_REGEX.test(publicKey)) {
    throw new HTTPError(400, 'INVALID_PUBLIC_KEY', 'Public key must be 44 characters (base64url)');
  }

  const cursor = c.req.query('cursor');
  const limitParam = c.req.query('limit');
  const limit = limitParam ? parseInt(limitParam, 10) : 20;

  if (Number.isNaN(limit) || limit < 1 || limit > 100) {
    throw new HTTPError(400, 'INVALID_LIMIT', 'Limit must be a number between 1 and 100');
  }

  const result = getComments(publicKey, cursor, limit);
  return c.json(result);
});

export { router as commentRoutes };
