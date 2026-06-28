import { getDb } from '../db/connection.js';
import { CardRow } from '../db/schema.js';
import type { CardResponse, CardCreateResponse, CardCreateRequest } from '../types/index.js';
import {
  generateKeyPair,
  publicKeyToBase64url,
  serverKeyToPem,
  pemToCryptoKey,
  initServerKey,
} from '../crypto/keys.js';
import crypto from 'node:crypto';
import { generateIdentity } from '../crypto/identity.js';
import { sign, verify } from '../crypto/sign.js';
import { config } from '../config.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Convert a database CardRow into an API CardResponse.
 * Maps snake_case DB columns to camelCase API fields.
 */
export function toCardResponse(row: CardRow): CardResponse {
  return {
    publicKey: row.public_key,
    title: row.title,
    content: row.content,
    byline: row.byline,
    isPublic: row.is_public === 1,
    uploaderIdentity: row.uploader_identity,
    createdAt: row.created_at,
  };
}

// ---------------------------------------------------------------------------
// Create
// ---------------------------------------------------------------------------

/**
 * Full card creation logic.
 *
 * Generates a secp256k1 keypair, creates the uploader identity, issues
 * `config.drawChancesPerCard` signed draw chances, inserts everything in a
 * single transaction, and returns the response including the private key
 * and initial chances.
 */
export function createCard(data: CardCreateRequest): CardCreateResponse {
  const db = getDb();

  // 1. Generate key pair
  const { publicKey: derPublicKey, privateKey: derPrivateKey } = generateKeyPair();
  const publicKey = publicKeyToBase64url(derPublicKey);
  const privateKeyPem = serverKeyToPem(derPrivateKey);

  // 2. Uploader identity
  const uploaderIdentity = generateIdentity(33);

  // 3. Draw chances – each signed by the server key
  const serverKey = initServerKey();
  const chances: Array<{ identity: string; serverSignature: string }> = [];
  for (let i = 0; i < config.drawChancesPerCard; i++) {
    const identity = generateIdentity(18);
    const message = JSON.stringify({ identity, role: 'chance' });
    const serverSignature = sign(serverKey.privateKey, message);
    chances.push({ identity, serverSignature });
  }

  // 4. Transaction – insert card + chances
  const insertCard = db.prepare(`
    INSERT INTO cards (public_key, private_key, title, content, byline, uploader_identity)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const insertChance = db.prepare(`
    INSERT INTO draw_chances (identity, server_signature, owner_identity)
    VALUES (?, ?, ?)
  `);

  db.transaction(() => {
    insertCard.run(publicKey, privateKeyPem, data.title, data.content, data.byline, uploaderIdentity);
    for (const chance of chances) {
      insertChance.run(chance.identity, chance.serverSignature, uploaderIdentity);
    }
  })();

  // 5. Read back the row to obtain the server-generated created_at
  const row = db.prepare('SELECT * FROM cards WHERE public_key = ?').get(publicKey) as CardRow | undefined;

  return {
    card: toCardResponse(row!),
    privateKey: privateKeyPem,
    chances,
  };
}

// ---------------------------------------------------------------------------
// Read single
// ---------------------------------------------------------------------------

/**
 * Retrieve a card by its compressed public key.
 */
/**
 * List public cards with pagination, ordered by newest first.
 */
export function listPublicCards(limit: number, offset: number): CardResponse[] {
  const db = getDb();
  const clampedLimit = Math.max(1, Math.min(100, Math.floor(limit)));
  const clampedOffset = Math.max(0, Math.floor(offset));
  const rows = db
    .prepare(
      'SELECT * FROM cards WHERE is_public = 1 ORDER BY created_at DESC LIMIT ? OFFSET ?',
    )
    .all(clampedLimit, clampedOffset) as CardRow[];
  return rows.map(toCardResponse);
}

export function getCardByPublicKey(publicKey: string): CardRow | undefined {
  const db = getDb();
  const row = db.prepare('SELECT * FROM cards WHERE public_key = ?').get(publicKey) as CardRow | undefined;
  return row ?? undefined;
}

// ---------------------------------------------------------------------------
// Random private card (draw target)
// ---------------------------------------------------------------------------

/**
 * Find a random private card, optionally excluding already-drawn keys.
 * Returns `undefined` when no eligible card exists.
 */
export function findRandomPrivateCard(excludeKeys: string[]): CardRow | undefined {
  const db = getDb();

  if (excludeKeys.length === 0) {
    const row = db
      .prepare('SELECT * FROM cards WHERE is_public = 0 ORDER BY RANDOM() LIMIT 1')
      .get() as CardRow | undefined;
    return row ?? undefined;
  }

  const placeholders = excludeKeys.map(() => '?').join(',');
  const sql = `SELECT * FROM cards WHERE is_public = 0 AND public_key NOT IN (${placeholders}) ORDER BY RANDOM() LIMIT 1`;
  const row = db.prepare(sql).get(...excludeKeys) as CardRow | undefined;
  return row ?? undefined;
}

// ---------------------------------------------------------------------------
// Access verification
// ---------------------------------------------------------------------------

/**
 * Verify that an identity + role pair can access a card.
 *
 * Public cards are accessible by anyone. For private cards the caller must
 * provide a valid cryptographic signature over `{ identity, role }` signed
 * with the card's private key. Verification is done against the public key.
 */
export function verifyCardAccess(
  card: CardRow,
  identity: string,
  role: string,
  signature: string,
): boolean {
  if (card.is_public === 1) return true;

  const message = JSON.stringify({ identity, role });
  const publicKey = crypto.createPublicKey(pemToCryptoKey(card.private_key));
  return verify(publicKey, message, signature);
}
