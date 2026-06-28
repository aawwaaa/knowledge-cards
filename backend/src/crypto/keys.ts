import crypto from 'node:crypto';
import { getDb } from '../db/connection.js';

/**
 * Generate a secp256k1 ECDSA key pair.
 *
 * @returns An object containing the public key and private key, both in DER format.
 */
export function generateKeyPair(): { publicKey: Buffer; privateKey: Buffer } {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', {
    namedCurve: 'secp256k1',
    publicKeyEncoding: { type: 'spki', format: 'der' },
    privateKeyEncoding: { type: 'pkcs8', format: 'der' },
  });
  return { publicKey, privateKey };
}

/**
 * Convert a DER-encoded SPKI public key to a 33-byte compressed format.
 *
 * @param derPublicKey - The DER-encoded SPKI public key.
 * @returns The 33-byte compressed public key (0x02/0x03 prefix + x coordinate).
 */
export function compressPublicKey(derPublicKey: Buffer): Buffer {
  const key = crypto.createPublicKey({ key: derPublicKey, format: 'der', type: 'spki' });
  const jwk = key.export({ format: 'jwk' }) as { x: string; y: string };

  const x = Buffer.from(jwk.x, 'base64url');
  const y = Buffer.from(jwk.y, 'base64url');

  const prefix = y[y.length - 1] % 2 === 0 ? 0x02 : 0x03;

  return Buffer.concat([Buffer.from([prefix]), x]);
}

/**
 * Convert a DER-encoded SPKI public key to a compressed base64url string.
 *
 * @param derPublicKey - The DER-encoded SPKI public key.
 * @returns The compressed public key encoded as a base64url string.
 */
export function publicKeyToBase64url(derPublicKey: Buffer): string {
  return compressPublicKey(derPublicKey).toString('base64url');
}

/**
 * Convert a DER-encoded PKCS8 private key to PEM format.
 *
 * @param derPrivateKey - The DER-encoded PKCS8 private key.
 * @returns The private key in PEM format.
 */
export function serverKeyToPem(derPrivateKey: Buffer): string {
  const key = crypto.createPrivateKey({ key: derPrivateKey, format: 'der', type: 'pkcs8' });
  return key.export({ type: 'pkcs8', format: 'pem' }) as string;
}

/**
 * Parse a PEM-encoded private key into a crypto KeyObject.
 *
 * @param pemPrivateKey - The PEM-encoded private key.
 * @returns A crypto KeyObject representing the private key.
 */
export function pemToCryptoKey(pemPrivateKey: string): crypto.KeyObject {
  return crypto.createPrivateKey({ key: pemPrivateKey, format: 'pem', type: 'pkcs8' });
}

/**
 * Parse a DER-encoded SPKI public key into a crypto KeyObject.
 *
 * @param derPublicKey - The DER-encoded SPKI public key.
 * @returns A crypto KeyObject representing the public key.
 */
export function derPublicKeyToCryptoKey(derPublicKey: Buffer): crypto.KeyObject {
  return crypto.createPublicKey({ key: derPublicKey, format: 'der', type: 'spki' });
}

/**
 * Initialize or retrieve the server signing key from the database.
 *
 * Checks the `server_config` table for an existing key pair. If none exists,
 * generates a new secp256k1 key pair, stores it, and returns both keys.
 *
 * @returns An object containing the private key in PEM format and the
 *          public key as a compressed base64url string.
 */
/**
 * Parse a compressed base64url-encoded public key back into a crypto KeyObject.
 *
 * Decodes the 44-character base64url string (33 bytes: 0x02/0x03 prefix + 32-byte x)
 * and wraps it in SPKI DER format for secp256k1 so it can be used by Node.js crypto.
 *
 * @param base64urlKey - The 44-character compressed public key in base64url.
 * @returns A crypto KeyObject suitable for signature verification.
 */
export function parseCompressedPublicKey(base64urlKey: string): crypto.KeyObject {
  const compressed = Buffer.from(base64urlKey, 'base64url');
  if (compressed.length !== 33) {
    throw new Error(`Invalid compressed key length: ${compressed.length} (expected 33)`);
  }

  // secp256k1 OID: 1.3.132.0.10
  const oid = Buffer.from([0x06, 0x05, 0x2b, 0x81, 0x04, 0x00, 0x0a]);
  const algorithmSeq = Buffer.concat([Buffer.from([0x30, 0x07]), oid]);
  const keyBitString = Buffer.concat([
    Buffer.from([0x03, compressed.length + 1, 0x00]),
    compressed,
  ]);
  const spki = Buffer.concat([
    Buffer.from([0x30, algorithmSeq.length + keyBitString.length]),
    algorithmSeq,
    keyBitString,
  ]);
  return crypto.createPublicKey({ key: spki, format: 'der', type: 'spki' });
}

export function initServerKey(): { privateKey: string; publicKey: string } {
  const db = getDb();

  const row = db.prepare('SELECT private_key, public_key FROM server_config WHERE id = 1').get() as
    | { private_key: string; public_key: string }
    | undefined;

  if (row) {
    return { privateKey: row.private_key, publicKey: row.public_key };
  }

  const { publicKey: derPublicKey, privateKey: derPrivateKey } = generateKeyPair();
  const pemPrivateKey = serverKeyToPem(derPrivateKey);
  const compressedPublicKey = publicKeyToBase64url(derPublicKey);

  db.prepare(
    'INSERT INTO server_config (id, private_key, public_key) VALUES (1, ?, ?)',
  ).run(pemPrivateKey, compressedPublicKey);

  return { privateKey: pemPrivateKey, publicKey: compressedPublicKey };
}
