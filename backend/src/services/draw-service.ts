import crypto from 'node:crypto';
import { getDb } from '../db/connection.js';
import { generateIdentity } from '../crypto/identity.js';
import { pemToCryptoKey, initServerKey } from '../crypto/keys.js';
import { sign, verify } from '../crypto/sign.js';
import { getChanceByIdentity, consumeChance } from './chance-service.js';
import { findRandomPrivateCard, toCardResponse } from './card-service.js';
import { HTTPError } from '../middleware/error-handler.js';
import type { DrawRequest, DrawResponse } from '../types/index.js';

// ---------------------------------------------------------------------------
// Draw
// ---------------------------------------------------------------------------

/**
 * Core draw logic: validates the chance token, finds a random private card,
 * generates a visitor identity, signs it with the card key, and consumes the
 * chance — all in one call.
 *
 * @throws {HTTPError} 403 – chance invalid or already consumed
 * @throws {HTTPError} 404 – no private cards available
 */
export function drawCard(data: DrawRequest): DrawResponse {
  const db = getDb();

  // 1. Look up the chance
  const chance = getChanceByIdentity(data.chanceIdentity);
  if (!chance) {
    throw new HTTPError(403, 'INVALID_CHANCE', 'Chance identity is invalid or already consumed');
  }

  // 2. Verify the chance was signed by the server
  const { privateKey: serverPem } = initServerKey();
  const serverPublicKey = crypto.createPublicKey(pemToCryptoKey(serverPem));
  const chanceMessage = JSON.stringify({ identity: data.chanceIdentity, role: 'chance' });

  if (!verify(serverPublicKey, chanceMessage, chance.server_signature)) {
    throw new HTTPError(403, 'INVALID_CHANCE', 'Chance signature verification failed');
  }

  // 3. Pick a random private card (excluding already-drawn keys)
  const card = findRandomPrivateCard(data.drawnKeys);
  if (!card) {
    throw new HTTPError(404, 'NO_CARDS_AVAILABLE', 'No private cards available for drawing');
  }

  // 4. Generate a visitor identity and sign it with the card's private key
  const visitorIdentity = generateIdentity(33);
  const cardKey = pemToCryptoKey(card.private_key);
  const visitorMessage = JSON.stringify({ identity: visitorIdentity, role: 'visitor' });
  const visitorSignature = sign(cardKey, visitorMessage);

  // 5. Consume the chance
  consumeChance(data.chanceIdentity);

  return {
    card: { ...toCardResponse(card), privateKey: card.private_key },
    visitorIdentity,
    visitorSignature,
  };
}
