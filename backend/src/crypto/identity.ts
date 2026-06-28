import crypto from 'node:crypto';

/**
 * Generate a random identity string.
 *
 * @param bytes - Number of random bytes to generate.
 * @returns A base64url-encoded identity string.
 */
export function generateIdentity(bytes: number): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

/**
 * Derive a short comment identity from a full identity.
 *
 * @param fullIdentity - The full base64url identity string.
 * @returns The first 8 characters of the full identity.
 */
export function commentIdentityFrom(fullIdentity: string): string {
  return fullIdentity.slice(0, 8);
}

/**
 * Generate a unique comment ID.
 *
 * @returns A 22-character base64url comment identifier.
 */
export function generateCommentId(): string {
  return crypto.randomBytes(16).toString('base64url').slice(0, 22);
}
