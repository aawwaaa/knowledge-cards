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
  testDir = mkdtempSync(join(tmpdir(), 'kc-draw-'));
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
// POST /api/v1/draw
// ---------------------------------------------------------------------------

describe('POST /api/v1/draw', () => {
  let cardAKey: string;
  let cardBKey: string;
  let chancesA: Array<{ identity: string; serverSignature: string }>;

  before(async () => {
    // Create two private cards so there is at least one card to draw
    const resA = await app.request('/api/v1/cards', {
      method: 'POST',
      headers: RATE_LIMIT_BYPASS,
      body: JSON.stringify({ title: 'Card A', content: 'First private card' }),
    });
    const bodyA = await resA.json();
    cardAKey = bodyA.card.publicKey;
    chancesA = bodyA.chances;
    assert.strictEqual(chancesA.length, 3);

    const resB = await app.request('/api/v1/cards', {
      method: 'POST',
      headers: RATE_LIMIT_BYPASS,
      body: JSON.stringify({ title: 'Card B', content: 'Second private card' }),
    });
    const bodyB = await resB.json();
    cardBKey = bodyB.card.publicKey;
  });

  it('draws a random card and returns 200 with visitor credentials', async () => {
    const res = await app.request('/api/v1/draw', {
      method: 'POST',
      headers: RATE_LIMIT_BYPASS,
      body: JSON.stringify({
        identity: 'a'.repeat(44),
        chanceIdentity: chancesA[0].identity,
        chanceSignature: chancesA[0].serverSignature,
        drawnKeys: [],
      }),
    });

    assert.strictEqual(res.status, 200);
    const body = await res.json();

    // Drawn card
    assert.ok(body.card);
    assert.match(body.card.publicKey, /^[A-Za-z0-9_-]{44}$/);
    assert.ok(typeof body.card.title === 'string');
    assert.ok(typeof body.card.content === 'string');
    assert.strictEqual(body.card.isPublic, false);
    assert.ok(typeof body.card.createdAt === 'string');
    // Private key included for the visitor
    assert.match(body.card.privateKey, /BEGIN PRIVATE KEY/, 'card.privateKey must be PEM format');
    // Uploader identity included
    assert.match(body.card.uploaderIdentity, /^[A-Za-z0-9_-]{44}$/, 'uploaderIdentity must be 44-char base64url');

    // Visitor credentials
    assert.match(body.visitorIdentity, /^[A-Za-z0-9_-]{44}$/);
    assert.ok(typeof body.visitorSignature === 'string' && body.visitorSignature.length > 0);
    // Visitor signature must be base64url
    assert.match(body.visitorSignature, /^[A-Za-z0-9_-]+$/);
  });

  it('returns 403 for an already-consumed chance', async () => {
    // chancesA[0] was consumed in the previous test
    const res = await app.request('/api/v1/draw', {
      method: 'POST',
      headers: RATE_LIMIT_BYPASS,
      body: JSON.stringify({
        identity: 'a'.repeat(44),
        chanceIdentity: chancesA[0].identity,
        chanceSignature: chancesA[0].serverSignature,
        drawnKeys: [],
      }),
    });

    assert.strictEqual(res.status, 403);
    const body = await res.json();
    assert.strictEqual(body.error, 'INVALID_CHANCE');
  });

  it('returns 403 for a non-existent chance identity', async () => {
    const res = await app.request('/api/v1/draw', {
      method: 'POST',
      headers: RATE_LIMIT_BYPASS,
      body: JSON.stringify({
        identity: 'a'.repeat(44),
        chanceIdentity: 'a'.repeat(24),
        chanceSignature: 'some-signature',
        drawnKeys: [],
      }),
    });

    assert.strictEqual(res.status, 403);
  });

  it('returns 404 when all cards are excluded via drawnKeys', async () => {
    // Use a fresh chance (chancesA[1]) but exclude every existing card
    const res = await app.request('/api/v1/draw', {
      method: 'POST',
      headers: RATE_LIMIT_BYPASS,
      body: JSON.stringify({
        identity: 'a'.repeat(44),
        chanceIdentity: chancesA[1].identity,
        chanceSignature: chancesA[1].serverSignature,
        drawnKeys: [cardAKey, cardBKey],
      }),
    });

    assert.strictEqual(res.status, 404);
    const body = await res.json();
    assert.strictEqual(body.error, 'NO_CARDS_AVAILABLE');
  });

  it('accepts draw without drawnKeys', async () => {
    // Use the third chance
    const res = await app.request('/api/v1/draw', {
      method: 'POST',
      headers: RATE_LIMIT_BYPASS,
      body: JSON.stringify({
        identity: 'b'.repeat(44),
        chanceIdentity: chancesA[2].identity,
        chanceSignature: chancesA[2].serverSignature,
      }),
    });

    assert.strictEqual(res.status, 200);
    const body = await res.json();
    assert.ok(body.card);
    assert.ok(body.visitorIdentity);
  });

  it('returns 400 for missing required fields', async () => {
    const res = await app.request('/api/v1/draw', {
      method: 'POST',
      headers: RATE_LIMIT_BYPASS,
      body: JSON.stringify({
        // missing identity and chanceIdentity
        drawnKeys: [],
      }),
    });

    assert.strictEqual(res.status, 400);
    const body = await res.json();
    assert.strictEqual(body.error, 'VALIDATION_ERROR');
  });

});
