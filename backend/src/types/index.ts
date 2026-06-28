import { z } from 'zod';

// ============================================================================
// Identity Types
// ============================================================================

/**
 * Base64url-encoded string (URL-safe base64 without padding).
 * Used as a branded type for compile-time type safety.
 */
export type Base64Url = string & { readonly __brand: unique symbol };

/**
 * Uploader identity: 44 characters (32 random bytes, base64url-encoded).
 * Used to identify the uploader of a card.
 */
export type UploaderIdentity = Base64Url;

/**
 * Visitor identity: 44 characters (32 random bytes, base64url-encoded).
 * Used to identify a visitor who draws a card.
 */
export type VisitorIdentity = Base64Url;

/**
 * Chance identity: 24 characters (16 random bytes, base64url-encoded).
 * Represents a single draw chance issued by the server.
 */
export type ChanceIdentity = Base64Url;

/**
 * Comment identity: 8 characters (first 8 of the full comment identity).
 * Used to identify the author of a comment.
 */
export type CommentIdentity = string;

/**
 * Comment ID: 22 characters (first 22 of base64url(16 random bytes)).
 * Uniquely identifies a single comment.
 */
export type CommentId = string;

// ============================================================================
// API Request Schemas (Zod)
// ============================================================================

/**
 * Schema for POST /api/v1/cards
 * Creates a new knowledge card.
 */
export const cardCreateSchema = z.object({
  /** Card title — 1 to 200 characters */
  title: z.string().min(1).max(200),
  /** Card content (Markdown body) — 1 to 100,000 characters */
  content: z.string().min(1).max(100000),
  /** Optional byline — 0 to 100 characters, defaults to empty string */
  byline: z.string().max(100).default(''),
});

/** Inferred type from cardCreateSchema */
export type CardCreateRequest = z.infer<typeof cardCreateSchema>;

/**
 * Schema for POST /api/v1/chances/claim
 * Claims draw chances using an uploader identity.
 */
export const claimSchema = z.object({
  /** Uploader identity (44 characters, base64url) */
  identity: z.string().length(44),
});

/** Inferred type from claimSchema */
export type ClaimRequest = z.infer<typeof claimSchema>;

/**
 * Schema for POST /api/v1/draw
 * Draws a card using a signed chance token.
 */
export const drawSchema = z.object({
  /** Chance identity (24 characters, base64url) */
  chanceIdentity: z.string().length(24),
  /** Cryptographic signature proving ownership of the chance */
  chanceSignature: z.string(),
  /** Optional array of drawn keys the visitor wants to filter by; defaults to empty */
  drawnKeys: z.array(z.string()).optional().default([]),
});

/** Inferred type from drawSchema */
export type DrawRequest = z.infer<typeof drawSchema>;

/**
 * Schema for POST /api/v1/cards/:publicKey/comments
 * Creates a comment on a card.
 */
export const commentCreateSchema = z.object({
  /** Display name — 1 to 50 characters */
  nickname: z.string().max(50),
  /** Comment body — 1 to 5,000 characters */
  content: z.string().min(1).max(5000),
  /** Optional parent comment ID for threaded replies */
  replyCommentId: z.string().optional(),
});

/** Inferred type from commentCreateSchema */
export type CommentCreateRequest = z.infer<typeof commentCreateSchema>;

// ============================================================================
// Auth Header Schema
// ============================================================================

/**
 * Schema for authentication headers:
 * - X-Identity (44 chars)
 * - X-Role ("uploader" | "visitor")
 * - X-Signature (arbitrary-length cryptographic signature)
 */
export const authHeadersSchema = z.object({
  /** Verified identity string (44 characters, base64url) */
  identity: z.string().length(44),
  /** Role associated with the identity */
  role: z.enum(['uploader', 'visitor']),
  /** Cryptographic signature over the request payload */
  signature: z.string(),
});

/** Inferred type from authHeadersSchema */
export type AuthHeaders = z.infer<typeof authHeadersSchema>;

// ============================================================================
// API Response Types
// ============================================================================

/**
 * Standard card representation returned by the API.
 * Excludes sensitive fields such as the private key.
 */
export interface CardResponse {
  /** Public key used to identify and share the card */
  publicKey: string;
  /** Card title */
  title: string;
  /** Card content (Markdown body) */
  content: string;
  /** Optional byline */
  byline: string;
  /** Whether the card is publicly visible */
  isPublic: boolean;
  /** Uploader identity (44 characters) */
  uploaderIdentity: string;
  /** ISO-8601 timestamp of creation */
  createdAt: string;
}

/**
 * Response returned after successfully creating a card.
 * Includes the private key (for the uploader) and initial draw chances.
 */
export interface CardCreateResponse {
  /** The created card (without private key) */
  card: CardResponse;
  /** Private key that the uploader must store to manage the card */
  privateKey: string;
  /** Initial draw chances issued to the uploader */
  chances: Array<{ identity: string; serverSignature: string }>;
}

/**
 * Response returned for listing public cards.
 */
export interface PublicCardListResponse {
  /** Array of public card objects */
  cards: CardResponse[];
}

/**
 * Draw-specific card response that includes the private key.
 * The visitor needs the private key to sign comments and prove access.
 */
export interface DrawCardResponse extends CardResponse {
  /** Private key of the drawn card (PEM format) */
  privateKey: string;
}

/**
 * Response returned after claiming draw chances.
 */
export interface ChanceClaimResponse {
  /** One or more draw chances issued by the server */
  chances: Array<{ identity: string; serverSignature: string }>;
}

/**
 * Response returned after successfully drawing a card.
 * Includes the drawn card (with private key for the visitor)
 * together with visitor-specific signatures.
 */
export interface DrawResponse {
  /** The drawn card (includes private key for the visitor) */
  card: DrawCardResponse;
  /** Visitor identity that performed the draw */
  visitorIdentity: string;
  /** Cryptographic signature for the visitor */
  visitorSignature: string;
}

/**
 * Single comment on a card.
 */
export interface CommentResponse {
  /** Comment ID (22 characters) */
  commentId: string;
  /** Public key of the card this comment belongs to */
  cardPublicKey: string;
  /** Comment identity (8 characters) — truncated author identifier */
  commentIdentity: string;
  /** Display name of the commenter */
  nickname: string;
  /** Comment body */
  content: string;
  /** Parent comment ID if this is a reply, or null for top-level comments */
  replyCommentId: string | null;
  /** ISO-8601 timestamp of creation */
  createdAt: string;
}

/**
 * Paginated list of comments returned by the API.
 */
export interface CommentListResponse {
  /** Array of comment objects */
  comments: CommentResponse[];
  /** Cursor for fetching the next page (absent if no more results) */
  nextCursor?: string;
  /** Whether additional pages exist */
  hasMore: boolean;
}

// ============================================================================
// Error Response
// ============================================================================

/**
 * Standard error envelope returned by the API on failure.
 */
export interface ErrorResponse {
  /** Machine-readable error code */
  error: string;
  /** Human-readable error description */
  message: string;
}
