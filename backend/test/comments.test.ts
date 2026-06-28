import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

// ---------------------------------------------------------------------------
// Shared state
// ---------------------------------------------------------------------------

let app: ReturnType<typeof import('hono').Hono>;
let testDir: string;

const RATE_LIMIT_BYPASS = {
  'Content-Type': 'application/json',
  'X-Forwarded-For': '127.0.0.1',
};

// ---------------------------------------------------------------------------
// Setup / teardown
// ---------------------------------------------------------------------------

before(async () => {
  testDir = mkdtempSync(join(tmpdir(), 'kc-comments-'));
  process.env.DB_PATH = join(testDir, 'test.db');

  const [{ initDatabase }, { initSchema }, { initServerKey }, { Hono }, { errorHandler }] =
    await Promise.all([
      import('../src/db/connection.js'),
      import('../src/db/schema.js'),
      import('../src/crypto/keys.js'),
      import('hono'),
      import('../src/middleware/error-handler.js'),
    ]);

  initDatabase();
  initSchema();
  initServerKey();

  const [{ cardRoutes }, { chanceRoutes }, { drawRoutes }, { commentRoutes }] = await Promise.all([
    import('../src/routes/cards.js'),
    import('../src/routes/chances.js'),
    import('../src/routes/draw.js'),
    import('../src/routes/comments.js'),
  ]);

  app = new Hono();
  app.onError(errorHandler);
  app.route('/api/v1', cardRoutes);
  app.route('/api/v1', chanceRoutes);
  app.route('/api/v1', drawRoutes);
  app.route('/api/v1', commentRoutes);
});

after(async () => {
  const { closeDatabase } = await import('../src/db/connection.js');
  closeDatabase();
  if (testDir) rmSync(testDir, { recursive: true, force: true });
});

// ---------------------------------------------------------------------------
// POST /api/v1/cards/:publicKey/comments
// ---------------------------------------------------------------------------

describe('POST /api/v1/cards/:publicKey/comments', () => {
  let publicKey: string;
  let cardPrivateKey: string;
  let identity: string;
  let validSignature: string;
  let sign: (key: string | import('crypto').KeyObject, msg: string) => string;
  let generateIdentity: (bytes: number) => string;

  before(async () => {
    // Load crypto helpers
    ({ sign } = await import('../src/crypto/sign.js'));
    ({ generateIdentity } = await import('../src/crypto/identity.js'));

    // Create a card to comment on
    const cardRes = await app.request('/api/v1/cards', {
      method: 'POST',
      headers: RATE_LIMIT_BYPASS,
      body: JSON.stringify({ title: 'Commentable Card', content: 'Comments go here' }),
    });
    const cardBody = await cardRes.json();
    publicKey = cardBody.card.publicKey;
    cardPrivateKey = cardBody.privateKey;

    // Pre-compute a valid auth signature
    identity = generateIdentity(33);
    const role = 'visitor';
    const message = JSON.stringify({ identity, role });
    validSignature = sign(cardPrivateKey, message);
  });

  it('creates a comment and returns 201 with correct shape', async () => {
    const res = await app.request(`/api/v1/cards/${publicKey}/comments`, {
      method: 'POST',
      headers: {
        ...RATE_LIMIT_BYPASS,
        'X-Identity': identity,
        'X-Role': 'visitor',
        'X-Signature': validSignature,
      },
      body: JSON.stringify({
        nickname: 'Tester',
        content: 'Great card!',
      }),
    });

    assert.strictEqual(res.status, 201);
    const body = await res.json();

    assert.match(body.commentId, /^[A-Za-z0-9_-]{22}$/);
    assert.strictEqual(body.cardPublicKey, publicKey);
    assert.strictEqual(body.commentIdentity.length, 8);
    assert.strictEqual(body.nickname, 'Tester');
    assert.strictEqual(body.content, 'Great card!');
    assert.strictEqual(body.replyCommentId, null);
    assert.ok(typeof body.createdAt === 'string' && body.createdAt.length > 0);
  });

  it('returns 401 without auth headers', async () => {
    const res = await app.request(`/api/v1/cards/${publicKey}/comments`, {
      method: 'POST',
      headers: RATE_LIMIT_BYPASS,
      body: JSON.stringify({ nickname: 'X', content: 'No auth' }),
    });

    assert.strictEqual(res.status, 401);
    const body = await res.json();
    assert.strictEqual(body.error, 'MISSING_AUTH');
  });

  it('returns 403 with an invalid signature', async () => {
    const res = await app.request(`/api/v1/cards/${publicKey}/comments`, {
      method: 'POST',
      headers: {
        ...RATE_LIMIT_BYPASS,
        'X-Identity': identity,
        'X-Role': 'visitor',
        'X-Signature': 'a'.repeat(88),
      },
      body: JSON.stringify({ nickname: 'X', content: 'Bad sig' }),
    });

    assert.strictEqual(res.status, 403);
    const body = await res.json();
    assert.strictEqual(body.error, 'FORBIDDEN');
  });

  it('returns 404 for non-existent card', async () => {
    const fakeKey = 'a'.repeat(44);

    const res = await app.request(`/api/v1/cards/${fakeKey}/comments`, {
      method: 'POST',
      headers: {
        ...RATE_LIMIT_BYPASS,
        'X-Identity': identity,
        'X-Role': 'visitor',
        'X-Signature': validSignature,
      },
      body: JSON.stringify({ nickname: 'X', content: 'Ghost card' }),
    });

    assert.strictEqual(res.status, 404);
    const body = await res.json();
    assert.strictEqual(body.error, 'CARD_NOT_FOUND');
  });

  it('returns 400 for invalid public key format', async () => {
    const res = await app.request('/api/v1/cards/short-key/comments', {
      method: 'POST',
      headers: {
        ...RATE_LIMIT_BYPASS,
        'X-Identity': identity,
        'X-Role': 'visitor',
        'X-Signature': validSignature,
      },
      body: JSON.stringify({ nickname: 'X', content: 'Invalid key' }),
    });

    assert.strictEqual(res.status, 400);
  });

  it('returns 400 for invalid role', async () => {
    const res = await app.request(`/api/v1/cards/${publicKey}/comments`, {
      method: 'POST',
      headers: {
        ...RATE_LIMIT_BYPASS,
        'X-Identity': identity,
        'X-Role': 'admin',
        'X-Signature': validSignature,
      },
      body: JSON.stringify({ nickname: 'X', content: 'Bad role' }),
    });

    assert.strictEqual(res.status, 400);
    const body = await res.json();
    assert.strictEqual(body.error, 'INVALID_ROLE');
  });

  it('returns 400 for empty comment content', async () => {
    const res = await app.request(`/api/v1/cards/${publicKey}/comments`, {
      method: 'POST',
      headers: {
        ...RATE_LIMIT_BYPASS,
        'X-Identity': identity,
        'X-Role': 'visitor',
        'X-Signature': validSignature,
      },
      body: JSON.stringify({ nickname: 'X', content: '' }),
    });

    assert.strictEqual(res.status, 400);
  });

  it('returns 400 for missing nickname', async () => {
    const res = await app.request(`/api/v1/cards/${publicKey}/comments`, {
      method: 'POST',
      headers: {
        ...RATE_LIMIT_BYPASS,
        'X-Identity': identity,
        'X-Role': 'visitor',
        'X-Signature': validSignature,
      },
      body: JSON.stringify({ content: 'No nickname' }),
    });

    assert.strictEqual(res.status, 400);
  });

  it('accepts comment with replyCommentId', async () => {
    // First create a parent comment
    const parentRes = await app.request(`/api/v1/cards/${publicKey}/comments`, {
      method: 'POST',
      headers: {
        ...RATE_LIMIT_BYPASS,
        'X-Identity': identity,
        'X-Role': 'visitor',
        'X-Signature': validSignature,
      },
      body: JSON.stringify({ nickname: 'Parent', content: 'I am the parent' }),
    });
    const parent = await parentRes.json();
    assert.strictEqual(parentRes.status, 201);

    // Reply to it
    const replyRes = await app.request(`/api/v1/cards/${publicKey}/comments`, {
      method: 'POST',
      headers: {
        ...RATE_LIMIT_BYPASS,
        'X-Identity': identity,
        'X-Role': 'visitor',
        'X-Signature': validSignature,
      },
      body: JSON.stringify({
        nickname: 'Child',
        content: 'I am the reply',
        replyCommentId: parent.commentId,
      }),
    });

    assert.strictEqual(replyRes.status, 201);
    const reply = await replyRes.json();
    assert.strictEqual(reply.replyCommentId, parent.commentId);
  });
});

// ---------------------------------------------------------------------------
// GET /api/v1/cards/:publicKey/comments
// ---------------------------------------------------------------------------

describe('GET /api/v1/cards/:publicKey/comments', () => {
  let publicKey: string;
  let cardPrivateKey: string;
  let identity: string;
  let sign: (key: string | import('crypto').KeyObject, msg: string) => string;
  let generateIdentity: (bytes: number) => string;

  /** Create a comment and return the response body. */
  async function createComment(nickname: string, content: string) {
    const id = generateIdentity(33);
    const message = JSON.stringify({ identity: id, role: 'visitor' });
    const sig = sign(cardPrivateKey, message);

    const res = await app.request(`/api/v1/cards/${publicKey}/comments`, {
      method: 'POST',
      headers: {
        ...RATE_LIMIT_BYPASS,
        'X-Identity': id,
        'X-Role': 'visitor',
        'X-Signature': sig,
      },
      body: JSON.stringify({ nickname, content }),
    });
    return res.json();
  }

  before(async () => {
    ({ sign } = await import('../src/crypto/sign.js'));
    ({ generateIdentity } = await import('../src/crypto/identity.js'));

    // Create a card with several comments for pagination tests
    const cardRes = await app.request('/api/v1/cards', {
      method: 'POST',
      headers: RATE_LIMIT_BYPASS,
      body: JSON.stringify({ title: 'Paginated Comments', content: 'Many comments' }),
    });
    const cardBody = await cardRes.json();
    publicKey = cardBody.card.publicKey;
    cardPrivateKey = cardBody.privateKey;

    // Insert 5 comments with slight delays to ensure unique timestamps
    identity = generateIdentity(33);
    for (let i = 1; i <= 5; i++) {
      await new Promise((r) => setTimeout(r, 5));
      await createComment(`User${i}`, `Comment number ${i}`);
    }
  });

  it('returns empty list for card with no comments (different card)', async () => {
    // Create a fresh card without comments
    const cardRes = await app.request('/api/v1/cards', {
      method: 'POST',
      headers: RATE_LIMIT_BYPASS,
      body: JSON.stringify({ title: 'Empty Card', content: 'No comments yet' }),
    });
    const { card } = await cardRes.json();

    const res = await app.request(`/api/v1/cards/${card.publicKey}/comments`);
    assert.strictEqual(res.status, 200);
    const body = await res.json();
    assert.deepStrictEqual(body.comments, []);
    assert.strictEqual(body.hasMore, false);
  });

  it('returns comments in reverse chronological order with default limit', async () => {
    const res = await app.request(`/api/v1/cards/${publicKey}/comments`);
    assert.strictEqual(res.status, 200);
    const body = await res.json();

    assert.ok(body.comments.length >= 5);
    // Newest first
    for (let i = 1; i < body.comments.length; i++) {
      assert.ok(
        body.comments[i - 1].createdAt >= body.comments[i].createdAt,
        'comments must be sorted newest first',
      );
    }
    // hasMore should be false since we have exactly 5 and default limit is 20
    assert.strictEqual(body.hasMore, false);
    assert.strictEqual(body.nextCursor, undefined);
  });

  it('supports cursor-based pagination with limit=2', async () => {
    // Page 1: first 2 comments (newest)
    const page1 = await app.request(
      `/api/v1/cards/${publicKey}/comments?limit=2`,
    );
    assert.strictEqual(page1.status, 200);
    const p1 = await page1.json();

    assert.strictEqual(p1.comments.length, 2);
    assert.strictEqual(p1.hasMore, true);
    assert.ok(p1.nextCursor);

    // Page 2: next 2 comments using the cursor
    const page2 = await app.request(
      `/api/v1/cards/${publicKey}/comments?limit=2&cursor=${encodeURIComponent(p1.nextCursor)}`,
    );
    assert.strictEqual(page2.status, 200);
    const p2 = await page2.json();

    assert.strictEqual(p2.comments.length, 2);
    assert.strictEqual(p2.hasMore, true);
    assert.ok(p2.nextCursor);

    // The second page's newest should be older than the first page's oldest
    assert.ok(p2.comments[0].createdAt < p1.comments[1].createdAt);

    // Page 3: remaining 1 comment
    const page3 = await app.request(
      `/api/v1/cards/${publicKey}/comments?limit=2&cursor=${encodeURIComponent(p2.nextCursor)}`,
    );
    assert.strictEqual(page3.status, 200);
    const p3 = await page3.json();

    assert.strictEqual(p3.comments.length, 1);
    assert.strictEqual(p3.hasMore, false);
    assert.strictEqual(p3.nextCursor, undefined);
  });

  it('respects limit parameter up to 100', async () => {
    const res = await app.request(
      `/api/v1/cards/${publicKey}/comments?limit=100`,
    );
    assert.strictEqual(res.status, 200);
    const body = await res.json();
    // We only have 5 comments, so all should be returned
    assert.strictEqual(body.comments.length, 5);
  });

  it('returns 400 for limit outside range', async () => {
    const res = await app.request(
      `/api/v1/cards/${publicKey}/comments?limit=0`,
    );
    assert.strictEqual(res.status, 400);
    const body = await res.json();
    assert.strictEqual(body.error, 'INVALID_LIMIT');
  });

  it('returns 400 for non-numeric limit', async () => {
    const res = await app.request(
      `/api/v1/cards/${publicKey}/comments?limit=abc`,
    );
    assert.strictEqual(res.status, 400);
  });
});
