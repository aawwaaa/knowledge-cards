# Frontend Fix Required — 签名格式规格

后端 ECDSA 签名流程使用 **Node.js crypto**，前端 `@noble/curves` 必须对齐以下 3 点。

---

## 1. 消息格式

后端对所有签名/验签的统一消息格式：

```
JSON.stringify({ identity, role })
```

示例：
```json
{"identity":"LMRsGUiSVWnZMOX9utEuBKv3psC4RJSpb8Aiiyi8Emeu","role":"uploader"}
```

前端必须使用**完全相同的字符串**作为签名输入，不能使用 `${identity}:role=uploader` 或其他格式。

---

## 2. 签名流程

后端 `sign.ts` 内部：

```typescript
const signer = crypto.createSign('SHA256');
signer.update(message);                     // 原始消息 UTF-8
signer.end();
const sig = signer.sign(privateKey);         // ECDSA signature
return sig.toString('base64url');            // DER 编码 + base64url
```

后端 `verify.ts` 内部：

```typescript
const verifier = crypto.createVerify('SHA256');
verifier.update(message);
verifier.end();
return verifier.verify(publicKey, Buffer.from(signature, 'base64url'));
```

对应的前端实现（`@noble/curves`）：

```typescript
import { secp256k1 } from '@noble/curves/secp256k1';
import { sha256 } from '@noble/hashes/sha256';

/** UTF-8 → Uint8Array → SHA256 → 32 bytes */
function hashMessage(message: string): Uint8Array {
  const msgBytes = new TextEncoder().encode(message);
  return sha256(msgBytes);
}

/** bytes → base64url (RFC 4648 §5, no padding) */
function bytesToBase64url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary)
    .replace(/=+$/, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

export function signMessage(message: string, privateKey: string): string {
  const msgHash = hashMessage(message);                // 1. SHA256
  const privBytes = privateKeyToBytes(privateKey);     // 2. hex → bytes
  const sig = secp256k1.sign(msgHash, privBytes);
  return bytesToBase64url(sig.toDERRawBytes());        // 3. DER + base64url
}
```

> `@noble/curves` 依赖 `@noble/hashes`，可直接 `import { sha256 } from '@noble/hashes/sha256'`。

### 关键点对照表

| 步骤 | Node.js crypto (后端) | @noble/curves (前端) |
|------|----------------------|---------------------|
| 哈希 | `createSign('SHA256')` 内置 | 显式调用 `sha256()` |
| 签名 | `sign(privateKey)` → DER | `secp256k1.sign(hash, priv)` → Signature 对象 → `.toDERRawBytes()` |
| 编码 | `Buffer.toString('base64url')` | 自定义 `bytesToBase64url()` (RFC 4648 §5, 无 padding) |

---

## 3. 签名输出格式

| 属性 | 值 |
|------|-----|
| 编码 | **DER** (70-72 bytes), **非** compact raw (64 bytes) |
| 字符编码 | **base64url** (RFC 4648 §5), 无 `+` `/` `=` |
| 不允许 | hex 编码, base64 (有 `+` `/`) |

后端 `verify()` 用 `Buffer.from(signature, 'base64url')` 解码，base64url 解码 hex 字符串会产生完全不同的字节序列，验证必然失败。

---

## 4. 前端签名函数修正

### createUploaderSignature

```typescript
export function createUploaderSignature(
  identity: string,
  privateKey: string,
): { role: 'uploader'; signature: string } {
  const message = JSON.stringify({ identity, role: 'uploader' });  // ✅ 统一格式
  const signature = signMessage(message, privateKey);
  return { role: 'uploader', signature };
}
```

### createVisitorSignature

```typescript
export function createVisitorSignature(
  identity: string,
  cardPublicKey: string,
  privateKey: string,
): { role: 'visitor'; signature: string } {
  const message = JSON.stringify({ identity, role: 'visitor' });   // ✅ 统一格式
  const signature = signMessage(message, privateKey);
  return { role: 'visitor', signature };
}
```

> **注意**：`createVisitorSignature` 的 `message` **不再包含 `card=${publicKey}`**。后端验证 visitor 身份时只检查 `{ identity, role }`，不含 card publicKey。这是后端 `verifyCardAccess()` 和 `createComment()` 的统一行为。

---

## 5. 验证清单

| # | 检查项 | 预期 |
|---|--------|------|
| 1 | 签名消息格式 | `JSON.stringify({ identity, role })` |
| 2 | 消息编码前的哈希 | SHA256 |
| 3 | 签名编码 | DER, 非 compact raw |
| 4 | 签名输出字符编码 | base64url, 无 `+` `/` `=` |
| 5 | 私钥字节解析 | hex → Uint8Array (32 bytes) |
| 6 | X-Signature header 值 | 与 `signMessage()` 返回值一致 |
