import { getDb } from '../db/connection.js';
import { CommentRow } from '../db/schema.js';
import type {
  CommentResponse,
  CommentListResponse,
  CommentCreateRequest,
} from '../types/index.js';
import { commentIdentityFrom, generateCommentId } from '../crypto/identity.js';
import { pemToCryptoKey } from '../crypto/keys.js';
import crypto from 'node:crypto';
import { verify } from '../crypto/sign.js';
import { getCardByPublicKey } from './card-service.js';
import { HTTPError } from '../middleware/error-handler.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Convert a database CommentRow into an API CommentResponse.
 * Maps snake_case DB columns to camelCase API fields.
 */
export function toCommentResponse(row: CommentRow): CommentResponse {
  return {
    commentId: row.comment_id,
    cardPublicKey: row.card_public_key,
    commentIdentity: row.comment_identity,
    nickname: row.nickname,
    content: row.content,
    replyCommentId: row.reply_comment_id ?? null,
    createdAt: row.created_at,
  };
}

// ---------------------------------------------------------------------------
// Create
// ---------------------------------------------------------------------------

/**
 * Create a comment on a card.
 *
 * Validates that the card exists, authenticates the caller via cryptographic
 * signature, checks the blacklist, and inserts the comment.
 *
 * @throws {HTTPError} 404 if the card does not exist
 * @throws {HTTPError} 403 if authentication or blacklist check fails
 */
export function createComment(
  cardPublicKey: string,
  data: CommentCreateRequest,
  identity: string,
  role: string,
  signature: string,
): CommentResponse {
  const db = getDb();

  // 1. Look up the card
  const card = getCardByPublicKey(cardPublicKey);
  if (!card) {
    throw new HTTPError(404, 'CARD_NOT_FOUND', 'Card not found');
  }

  // 2. Authenticate the caller
  const authMessage = JSON.stringify({ identity, role });
  const publicKey = crypto.createPublicKey(pemToCryptoKey(card.private_key));
  if (!verify(publicKey, authMessage, signature)) {
    throw new HTTPError(403, 'FORBIDDEN', 'Authentication failed');
  }

  // 3. Check blacklist (against truncated identity)
  const shortIdentity = commentIdentityFrom(identity);
  const blacklisted = db
    .prepare('SELECT 1 FROM blacklist WHERE identity = ?')
    .get(shortIdentity);
  if (blacklisted) {
    throw new HTTPError(403, 'BLACKLISTED', 'You have been blacklisted');
  }

  // 4. Generate comment ID and insert
  const commentId = generateCommentId();

  db.prepare(
    `INSERT INTO comments (comment_id, card_public_key, comment_identity, nickname, content, reply_comment_id)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(
    commentId,
    cardPublicKey,
    shortIdentity,
    data.nickname,
    data.content,
    data.replyCommentId ?? null,
  );

  // 5. Read back for server-generated created_at
  const row = db.prepare('SELECT * FROM comments WHERE comment_id = ?').get(commentId) as CommentRow;

  return toCommentResponse(row);
}

// ---------------------------------------------------------------------------
// List (paginated)
// ---------------------------------------------------------------------------

/**
 * Retrieve paginated comments for a card.
 *
 * Results are ordered by `created_at DESC` (newest first). Use the optional
 * `cursor` (a `created_at` value) to fetch the next page. The `limit` is
 * clamped to the range [1, 100] and defaults to 20.
 *
 * @throws {HTTPError} 404 if the card does not exist
 */
export function getComments(
  cardPublicKey: string,
  cursor?: string,
  limit = 20,
): CommentListResponse {
  const db = getDb();

  // 1. Verify card exists
  const card = getCardByPublicKey(cardPublicKey);
  if (!card) {
    throw new HTTPError(404, 'CARD_NOT_FOUND', 'Card not found');
  }

  // 2. Clamp limit
  const clampedLimit = Math.max(1, Math.min(100, Math.floor(limit)));

  // 3. Fetch one extra row to detect whether more results exist
  let rows: CommentRow[];

  if (cursor) {
    rows = db
      .prepare(
        `SELECT * FROM comments
         WHERE card_public_key = ? AND created_at < ?
         ORDER BY created_at DESC
         LIMIT ?`,
      )
      .all(cardPublicKey, cursor, clampedLimit + 1) as CommentRow[];
  } else {
    rows = db
      .prepare(
        `SELECT * FROM comments
         WHERE card_public_key = ?
         ORDER BY created_at DESC
         LIMIT ?`,
      )
      .all(cardPublicKey, clampedLimit + 1) as CommentRow[];
  }

  // 4. Detect hasMore and strip the extra row
  const hasMore = rows.length > clampedLimit;
  if (hasMore) {
    rows = rows.slice(0, clampedLimit);
  }

  const result: CommentListResponse = {
    comments: rows.map(toCommentResponse),
    hasMore,
  };

  if (hasMore && rows.length > 0) {
    result.nextCursor = rows[rows.length - 1].created_at;
  }

  return result;
}
