import { secp256k1 } from '@noble/curves/secp256k1';
import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex, hexToBytes } from '@noble/curves/abstract/utils';

/**
 * 将 PEM/hex 格式私钥转为 Uint8Array 字节
 * - PEM (PKCS#8): 自动提取 32 字节 secp256k1 私钥
 * - Hex: 直接用 hexToBytes
 */
function privateKeyToBytes(privateKey: string): Uint8Array {
  if (privateKey.includes('-----BEGIN')) {
    const base64 = privateKey
      .replace(/-----BEGIN [\w ]+-----/g, '')
      .replace(/-----END [\w ]+-----/g, '')
      .replace(/\s/g, '');
    const der = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    // secp256k1 PKCS#8 DER: find OCTET STRING (0x04) with length 32 (0x20)
    for (let i = 0; i < der.length - 33; i++) {
      if (der[i] === 0x04 && der[i + 1] === 0x20) {
        return der.slice(i + 2, i + 34);
      }
    }
    throw new Error('无效的 PEM 私钥格式');
  }
  return hexToBytes(privateKey);
}

/**
 * 生成 secp256k1 密钥对
 */
export function generateKeyPair(): { publicKey: string; privateKey: string } {
  const privateKey = secp256k1.utils.randomPrivateKey();
  const publicKey = secp256k1.getPublicKey(privateKey);
  return {
    privateKey: bytesToHex(privateKey),
    publicKey: bytesToHex(publicKey),
  };
}

// ─── Base64url helpers (RFC 4648 §5, no padding) ───

function bytesToBase64url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function base64urlToBytes(str: string): Uint8Array {
  const base64 = str.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(str.length / 4) * 4, '=');
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

// ─── Sign / Verify ───

/**
 * 使用私钥对消息签名
 *
 * 流程: message → SHA256 → secp256k1 sign → DER → base64url
 * 与后端 Node.js crypto: createSign('SHA256') + sign(privateKey) + base64url 完全对齐
 */
export function signMessage(message: string, privateKey: string): string {
  const msgHash = sha256(new TextEncoder().encode(message));
  const privBytes = privateKeyToBytes(privateKey);
  const sig = secp256k1.sign(msgHash, privBytes);
  return bytesToBase64url(sig.toDERRawBytes());
}

/**
 * 验证签名
 *
 * 流程: base64url → DER → secp256k1 verify + SHA256(message)
 * 与后端 Node.js crypto: createVerify('SHA256') + verify(publicKey, base64url signature) 完全对齐
 */
export function verifySignature(
  message: string,
  signature: string,
  publicKey: string
): boolean {
  try {
    const msgHash = sha256(new TextEncoder().encode(message));
    const sigBytes = base64urlToBytes(signature);
    const pubBytes = hexToBytes(publicKey);
    return secp256k1.verify(sigBytes, msgHash, pubBytes);
  } catch {
    return false;
  }
}

/**
 * 生成 44 字符的随机 identity
 */
export function generateIdentity(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes))
    .replace(/=/g, '')
    .substring(0, 44);
}

/**
 * 创建上传者签名
 */
export function createUploaderSignature(
  identity: string,
  privateKey: string
): { role: 'uploader'; signature: string } {
  const message = JSON.stringify({ identity, role: 'uploader' });
  const signature = signMessage(message, privateKey);
  return { role: 'uploader', signature };
}

/**
 * 创建访问者签名
 */
export function createVisitorSignature(
  identity: string,
  _cardPublicKey: string,
  privateKey: string
): { role: 'visitor'; signature: string } {
  const message = JSON.stringify({ identity, role: 'visitor' });
  const signature = signMessage(message, privateKey);
  return { role: 'visitor', signature };
}

/**
 * 从 privateKey 派生 publicKey（支持 PEM 与 hex 格式）
 */
export function getPublicKeyFromPrivate(privateKey: string): string {
  const pub = secp256k1.getPublicKey(privateKeyToBytes(privateKey));
  return bytesToHex(pub);
}

/**
 * 生成 UUID v4
 */
export function generateUUID(): string {
  return crypto.randomUUID();
}
