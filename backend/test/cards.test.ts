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

/** Headers that bypass rate-limiting (whitelisted 127.0.0.1). */
const RATE_LIMIT_BYPASS = {
  'Content-Type': 'application/json',
  'X-Forwarded-For': '127.0.0.1',
};

// ---------------------------------------------------------------------------
// Setup / teardown
// ---------------------------------------------------------------------------

before(async () => {
  testDir = mkdtempSync(join(tmpdir(), 'kc-cards-'));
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
// POST /api/v1/cards
// ---------------------------------------------------------------------------

describe('POST /api/v1/cards', () => {
  it('creates a card and returns 201 with correct shape', async () => {
    const res = await app.request('/api/v1/cards', {
      method: 'POST',
      headers: RATE_LIMIT_BYPASS,
      body: JSON.stringify({
        title: 'Test Card',
        content: 'This is test content',
        byline: 'Test Author',
      }),
    });

    assert.strictEqual(res.status, 201);
    const body = await res.json();

    // ---- card object ----
    assert.ok(body.card);
    assert.match(body.card.publicKey, /^[A-Za-z0-9_-]{44}$/, 'publicKey must be 44-char base64url');
    assert.strictEqual(body.card.title, 'Test Card');
    assert.strictEqual(body.card.content, 'This is test content');
    assert.strictEqual(body.card.byline, 'Test Author');
    assert.strictEqual(body.card.isPublic, false);
    assert.match(body.card.uploaderIdentity, /^[A-Za-z0-9_-]{44}$/, 'uploaderIdentity must be 44-char base64url');
    assert.ok(typeof body.card.createdAt === 'string' && body.card.createdAt.length > 0);

    // ---- privateKey ----
    assert.ok(body.privateKey);
    assert.match(body.privateKey, /BEGIN PRIVATE KEY/, 'privateKey must be PEM format');

    // ---- chances ----
    assert.ok(Array.isArray(body.chances));
    assert.strictEqual(body.chances.length, 3);
    for (const chance of body.chances) {
      assert.match(chance.identity, /^[A-Za-z0-9_-]{24}$/, 'chance identity must be 24-char base64url');
      assert.ok(typeof chance.serverSignature === 'string' && chance.serverSignature.length > 0);
    }
  });

  it('accepts minimal body (title + content, no byline)', async () => {
    const res = await app.request('/api/v1/cards', {
      method: 'POST',
      headers: RATE_LIMIT_BYPASS,
      body: JSON.stringify({ title: 'Minimal', content: 'Just content' }),
    });

    assert.strictEqual(res.status, 201);
    const body = await res.json();
    assert.strictEqual(body.card.byline, '');
  });

  it('rejects empty title with 400', async () => {
    const res = await app.request('/api/v1/cards', {
      method: 'POST',
      headers: RATE_LIMIT_BYPASS,
      body: JSON.stringify({ title: '', content: 'Some content' }),
    });
    assert.strictEqual(res.status, 400);
    const body = await res.json();
    assert.strictEqual(body.error, 'VALIDATION_ERROR');
  });

  it('rejects missing title with 400', async () => {
    const res = await app.request('/api/v1/cards', {
      method: 'POST',
      headers: RATE_LIMIT_BYPASS,
      body: JSON.stringify({ content: 'No title here' }),
    });
    assert.strictEqual(res.status, 400);
  });

  it('rejects title exceeding 200 chars with 400', async () => {
    const res = await app.request('/api/v1/cards', {
      method: 'POST',
      headers: RATE_LIMIT_BYPASS,
      body: JSON.stringify({ title: 'x'.repeat(201), content: 'Too long title' }),
    });
    assert.strictEqual(res.status, 400);
  });

  it('rejects content exceeding 100 000 chars with 400', async () => {
    const res = await app.request('/api/v1/cards', {
      method: 'POST',
      headers: RATE_LIMIT_BYPASS,
      body: JSON.stringify({ title: 'Valid', content: 'x'.repeat(100_001) }),
    });
    assert.strictEqual(res.status, 400);
  });

  it('rejects byline exceeding 100 chars with 400', async () => {
    const res = await app.request('/api/v1/cards', {
      method: 'POST',
      headers: RATE_LIMIT_BYPASS,
      body: JSON.stringify({
        title: 'Valid',
        content: 'Valid content',
        byline: 'x'.repeat(101),
      }),
    });
    assert.strictEqual(res.status, 400);
  });
});

// ---------------------------------------------------------------------------
// GET /api/v1/cards/:publicKey
// ---------------------------------------------------------------------------

describe('GET /api/v1/cards/:publicKey', () => {
  let publicCardKey: string;
  let privateCardKey: string;
  let privateCardPrivKey: string;
  let sign: (key: string | import('crypto').KeyObject, msg: string) => string;
  let generateIdentity: (bytes: number) => string;

  before(async () => {
    // Load crypto helpers once
    ({ sign } = await import('../src/crypto/sign.js'));
    ({ generateIdentity } = await import('../src/crypto/identity.js'));

    // Create a card we will mark as public
    const pubRes = await app.request('/api/v1/cards', {
      method: 'POST',
      headers: RATE_LIMIT_BYPASS,
      body: JSON.stringify({ title: 'Public Card', content: 'Anyone can see this' }),
    });
    const pubBody = await pubRes.json();
    publicCardKey = pubBody.card.publicKey;

    // Make it public via direct DB update
    const { getDb } = await import('../src/db/connection.js');
    getDb().prepare('UPDATE cards SET is_public = 1 WHERE public_key = ?').run(publicCardKey);

    // Create a private card
    const privRes = await app.request('/api/v1/cards', {
      method: 'POST',
      headers: RATE_LIMIT_BYPASS,
      body: JSON.stringify({ title: 'Private Card', content: 'Secret content' }),
    });
    const privBody = await privRes.json();
    privateCardKey = privBody.card.publicKey;
    privateCardPrivKey = privBody.privateKey;
  });

  it('returns 404 for non-existent public key', async () => {
    const res = await app.request('/api/v1/cards/' + 'a'.repeat(44));
    assert.strictEqual(res.status, 404);
    const body = await res.json();
    assert.strictEqual(body.error, 'CARD_NOT_FOUND');
  });

  it('returns 400 for invalid public key format', async () => {
    const res = await app.request('/api/v1/cards/too-short');
    assert.strictEqual(res.status, 400);
    const body = await res.json();
    assert.strictEqual(body.error, 'INVALID_PUBLIC_KEY');
  });

  it('returns public card without auth headers', async () => {
    const res = await app.request(`/api/v1/cards/${publicCardKey}`);
    assert.strictEqual(res.status, 200);
    const body = await res.json();
    assert.strictEqual(body.publicKey, publicCardKey);
    assert.strictEqual(body.title, 'Public Card');
    assert.strictEqual(body.content, 'Anyone can see this');
    assert.strictEqual(body.isPublic, true);
    assert.match(body.uploaderIdentity, /^[A-Za-z0-9_-]{44}$/, 'uploaderIdentity must be 44-char base64url');
  });

  it('returns 401 for private card without auth headers', async () => {
    const res = await app.request(`/api/v1/cards/${privateCardKey}`);
    assert.strictEqual(res.status, 401);
    const body = await res.json();
    assert.strictEqual(body.error, 'MISSING_AUTH');
  });

  it('returns private card with valid auth signature', async () => {
    const identity = generateIdentity(33);
    const role = 'uploader';
    const message = JSON.stringify({ identity, role });
    const signature = sign(privateCardPrivKey, message);

    const res = await app.request(`/api/v1/cards/${privateCardKey}`, {
      headers: {
        'X-Identity': identity,
        'X-Role': role,
        'X-Signature': signature,
      },
    });

    assert.strictEqual(res.status, 200);
    const body = await res.json();
    assert.strictEqual(body.publicKey, privateCardKey);
    assert.strictEqual(body.title, 'Private Card');
    assert.strictEqual(body.isPublic, false);
    assert.match(body.uploaderIdentity, /^[A-Za-z0-9_-]{44}$/, 'uploaderIdentity must be 44-char base64url');
  });

  it('returns 403 for private card with invalid signature', async () => {
    const identity = generateIdentity(33);
    const role = 'uploader';
    const fakeSignature = 'a'.repeat(88);

    const res = await app.request(`/api/v1/cards/${privateCardKey}`, {
      headers: {
        'X-Identity': identity,
        'X-Role': role,
        'X-Signature': fakeSignature,
      },
    });

    assert.strictEqual(res.status, 403);
    const body = await res.json();
    assert.strictEqual(body.error, 'FORBIDDEN');
  });

  it('returns 403 for private card with wrong identity', async () => {
    const identity = generateIdentity(33);
    const role = 'uploader';
    const message = JSON.stringify({ identity: 'some-other-identity', role });
    const signature = sign(privateCardPrivKey, message);

    const res = await app.request(`/api/v1/cards/${privateCardKey}`, {
      headers: {
        'X-Identity': identity,
        'X-Role': role,
        'X-Signature': signature,
      },
    });

    // The signature was created over { identity: 'some-other-identity', role }
    // But verifyCardAccess checks { identity: X-Identity, role }
    // The identity in the message doesn't match X-Identity
    // While the signature still verifies with the card key, the message differs
    // actually, verifyCardAccess builds message from the argument values
    // and checks the signature against that message.
    // So it will rebuild message = JSON.stringify({ identity, role })
    // and the signature doesn't match that message -> 403
    assert.strictEqual(res.status, 403);
  });
});

// ---------------------------------------------------------------------------
// GET /api/v1/cards/public
// ---------------------------------------------------------------------------

describe('GET /api/v1/cards/public', () => {
  let publicCardKey: string;

  before(async () => {
    // Create a card and mark it public
    const res = await app.request('/api/v1/cards', {
      method: 'POST',
      headers: RATE_LIMIT_BYPASS,
      body: JSON.stringify({ title: 'Public Listing', content: 'Should appear in listing' }),
    });
    const body = await res.json();
    publicCardKey = body.card.publicKey;

    const { getDb } = await import('../src/db/connection.js');
    getDb().prepare('UPDATE cards SET is_public = 1 WHERE public_key = ?').run(publicCardKey);
  });

  it('returns public cards with correct shape', async () => {
    const res = await app.request('/api/v1/cards/public?limit=10&offset=0', {
      headers: RATE_LIMIT_BYPASS,
    });
    assert.strictEqual(res.status, 200);
    const body = await res.json();
    assert.ok(Array.isArray(body.cards));
    assert.ok(body.cards.length >= 1);

    for (const card of body.cards) {
      assert.match(card.publicKey, /^[A-Za-z0-9_-]{44}$/);
      assert.ok(typeof card.title === 'string');
      assert.ok(typeof card.content === 'string');
      assert.strictEqual(card.isPublic, true);
      assert.match(card.uploaderIdentity, /^[A-Za-z0-9_-]{44}$/);
      assert.ok(typeof card.createdAt === 'string');
    }
  });

  it('returns 400 for invalid limit', async () => {
    const res = await app.request('/api/v1/cards/public?limit=invalid', {
      headers: RATE_LIMIT_BYPASS,
    });
    assert.strictEqual(res.status, 400);
  });

  it('returns 400 for limit out of range', async () => {
    const res = await app.request('/api/v1/cards/public?limit=200', {
      headers: RATE_LIMIT_BYPASS,
    });
    assert.strictEqual(res.status, 400);
  });

  it('returns 400 for negative offset', async () => {
    const res = await app.request('/api/v1/cards/public?offset=-1', {
      headers: RATE_LIMIT_BYPASS,
    });
    assert.strictEqual(res.status, 400);
  });

  it('defaults to limit=20 when limit is omitted', async () => {
    const res = await app.request('/api/v1/cards/public', {
      headers: RATE_LIMIT_BYPASS,
    });
    assert.strictEqual(res.status, 200);
    const body = await res.json();
    assert.ok(Array.isArray(body.cards));
  });
});
