import crypto from 'node:crypto';

/**
 * Sign a message using ECDSA with secp256k1 and SHA-256.
 *
 * @param privateKey - The private key as a PEM string or crypto KeyObject.
 * @param message - The message string to sign (should be a serialised JSON string).
 * @returns The signature encoded as a base64url string.
 */
export function sign(
  privateKey: string | crypto.KeyObject,
  message: string,
): string {
  const signer = crypto.createSign('SHA256');
  signer.update(message);
  signer.end();
  const sig = signer.sign(privateKey);
  return sig.toString('base64url');
}

/**
 * Verify an ECDSA signature for a given message.
 *
 * @param publicKey - The public key as a DER-encoded Buffer or crypto KeyObject.
 * @param message - The message string that was signed (should be a serialised JSON string).
 * @param signature - The signature as a base64url string.
 * @returns `true` if the signature is valid, `false` otherwise.
 */
export function verify(
  publicKey: Buffer | crypto.KeyObject,
  message: string,
  signature: string,
): boolean {
  const verifier = crypto.createVerify('SHA256');
  verifier.update(message);
  verifier.end();
  return verifier.verify(publicKey, Buffer.from(signature, 'base64url'));
}
