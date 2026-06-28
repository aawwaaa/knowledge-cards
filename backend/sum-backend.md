# 知识卡片交换系统 — 后端完整设计

## 目录

1. [技术栈与项目结构](#1-技术栈与项目结构)
2. [密码学规格](#2-密码学规格)
3. [身份与签名方案](#3-身份与签名方案)
4. [数据库设计](#4-数据库设计)
5. [API 端点](#5-api-端点)
6. [速率限制](#6-速率限制)
7. [服务器启动流程](#7-服务器启动流程)
8. [安全注意事项](#8-安全注意事项)
9. [错误码汇总](#9-错误码汇总)
10. [package.json 关键依赖](#10-packagejson-关键依赖)

---

## 1. 技术栈与项目结构

### 技术栈

| 层面 | 选型 | 说明 |
| --- | --- | --- |
| 运行时 | Node.js 18+ | 要求原生 crypto 与 fetch |
| 框架 | Hono | 轻量、高性能，支持中间件模式 |
| 数据库 | better-sqlite3 | 同步 API，无需 async 事务 |
| 校验 | Zod | 运行时类型安全 |
| 日志 | pino | 低开销结构化日志 |
| 开发运行 | tsx | TypeScript 直接执行，无需编译 |
| 密钥 | secp256k1 | Node.js crypto 原生支持 |

### 项目结构

```
backend/
├── package.json
├── tsconfig.json
├── src/
│   ├── index.ts              # 入口：创建 Hono app，注册中间件与路由
│   ├── config.ts              # 配置常量：端口、速率限制参数等
│   ├── db/
│   │   ├── schema.ts          # 建表 DDL（初始化时执行）
│   │   ├── connection.ts      # better-sqlite3 单例连接
│   │   └── migrations/        # 未来迁移用（当前直接 schema.ts 初始化）
│   ├── crypto/
│   │   ├── keys.ts            # 密钥生成、公钥压缩编码
│   │   ├── sign.ts            # 签名与验签统一函数
│   │   └── identity.ts        # 各类 identity 生成
│   ├── middleware/
│   │   ├── rate-limiter.ts    # 内存滑动窗口限频中间件
│   │   ├── error-handler.ts   # 全局错误处理，统一 JSON 格式
│   │   └── validate.ts        # Zod 校验中间件工厂
│   ├── routes/
│   │   ├── cards.ts           # POST/GET /cards
│   │   ├── chances.ts         # POST /chances/claim
│   │   ├── draw.ts            # POST /draw
│   │   └── comments.ts        # POST/GET /comments
│   ├── services/
│   │   ├── card-service.ts    # 卡片业务逻辑
│   │   ├── chance-service.ts  # 抽卡机会业务逻辑
│   │   ├── draw-service.ts    # 抽取卡片核心逻辑
│   │   └── comment-service.ts # 评论业务逻辑
│   └── types/
│       └── index.ts           # 共享类型与 Zod schema
├── scripts/
│   └── make-public.mjs        # 将卡片设为公开（独立脚本）
└── test/                      # 测试文件
    ├── cards.test.ts
    ├── draw.test.ts
    └── comments.test.ts
```

---

## 2. 密码学规格

### 2.1 椭圆曲线

- **算法**: ECDSA，曲线 secp256k1
- **密钥生成**:

```typescript
const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', {
  namedCurve: 'secp256k1',
  publicKeyEncoding:  { type: 'spki', format: 'der' },
  privateKeyEncoding: { type: 'pkcs8', format: 'der' },
});
```

### 2.2 哈希

- **算法**: SHA-256
- **使用场景**: 内部不直接对外暴露哈希，消息摘要由 `crypto.createSign('SHA256')` 自动处理

### 2.3 签名

```typescript
import { createSign, createVerify } from 'node:crypto';

// 签名
function sign(pemPrivateKey: string, message: string): string {
  const signer = createSign('SHA256');
  signer.update(message);
  signer.end();
  const sig = signer.sign(pemPrivateKey); // DER 格式
  return base64urlEncode(sig);
}

// 验签
function verify(pemPublicKey: string, message: string, signature: string): boolean {
  const verifier = createVerify('SHA256');
  verifier.update(message);
  verifier.end();
  return verifier.verify(pemPublicKey, base64urlDecode(signature));
}
```

### 2.4 编码

- **Base64url** 严格按 RFC 4648 §5 实现：无填充 `=`，无 `+` `/`，分别替换为 `-` `_`
- 禁止出现 `+` `=` `/` 字符

```typescript
function base64urlEncode(buf: Buffer): string {
  return buf.toString('base64url'); // Node.js 16+ 原生支持
}
```

### 2.5 公钥格式

- **压缩格式** 33 bytes，编码后 44 字符 base64url
- secp256k1 压缩公钥: 前缀 `0x02` 或 `0x03` + x 坐标 32 bytes
- 原始 DER 格式的公钥需要先解析出原始点再压缩:

```typescript
import { createPublicKey } from 'node:crypto';

function compressPublicKey(derPublicKey: Buffer): Buffer {
  const key = createPublicKey({ key: derPublicKey, format: 'der', type: 'spki' });
  const raw = key.export({ format: 'jwk' }); // { x: string, y: string }
  const x = Buffer.from(raw.x!, 'base64url');
  const y = Buffer.from(raw.y!, 'base64url');
  const prefix = y[y.length - 1] % 2 === 0 ? 0x02 : 0x03;
  return Buffer.concat([Buffer.from([prefix]), x]);
}
```

### 2.6 随机数

- **全部使用** `crypto.randomBytes(n)`
- 禁止使用 `Math.random()` 或任何伪随机数生成器

---

## 3. 身份与签名方案

### 3.1 身份格式

| 身份类型 | 随机字节数 | Base64url 长度 | 生成时机 |
| --- | --- | --- | --- |
| uploader identity | 32 | 44 字符 | 上传卡片时 |
| visitor identity | 32 | 44 字符 | 抽取卡片时 |
| chance identity | 16 | 24 字符 | 上传卡片时（每个机会独立） |
| comment identity | — | 4-8 字符 | 44-char identity 取前 8 字符 |

```typescript
function generateIdentity(bytes: number): string {
  return base64urlEncode(crypto.randomBytes(bytes));
}

function commentIdentityFrom(fullIdentity: string): string {
  return fullIdentity.slice(0, 8);
}
```

### 3.2 消息格式

签名对象始终是 JSON 序列化后的字符串:

```typescript
const message = JSON.stringify({
  identity: "<44-char-identity>",
  role: "uploader" | "visitor" | "chance",
});
```

### 3.3 角色与签名方

| 角色 | 签名方 | 私钥来源 | 验签公钥 |
| --- | --- | --- | --- |
| uploader | 客户端 | 服务器下发（卡片私钥） | 卡片公钥 |
| visitor | 服务器 | 卡片私钥 | 卡片公钥 |
| chance | 服务器 | 服务器全局私钥 | 服务器全局公钥 |

### 3.4 验证规则

1. **uploader**: 客户端持有卡片私钥，自行签名后发送给服务器，服务器用卡片公钥验证
2. **visitor**: 服务器在抽卡时用卡片私钥签名 visitor identity，下发客户端，后续查看/评论时客户端出示，服务器用卡片公钥验证
3. **chance**: 服务器用全局私钥签名 chance identity，客户端领取时出示，服务器用全局公钥验证

---

## 4. 数据库设计

### 4.1 DDL

所有时间字段默认 `CURRENT_TIMESTAMP`，SQLite 无独立时间类型，使用 TEXT 存储 ISO 8601 字符串。

```sql
-- 服务器全局密钥表（仅一行）
CREATE TABLE IF NOT EXISTS server_config (
    id          INTEGER PRIMARY KEY CHECK (id = 1),  -- 强制单行
    private_key TEXT    NOT NULL,                      -- PEM 格式
    public_key  TEXT    NOT NULL,                      -- 压缩公钥 base64url
    created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- 卡片表
CREATE TABLE IF NOT EXISTS cards (
    public_key         TEXT    PRIMARY KEY,              -- 压缩公钥 44 chars
    private_key        TEXT    NOT NULL,                  -- PEM 格式，仅服务器持有
    title              TEXT    NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
    content            TEXT    NOT NULL CHECK (length(content) BETWEEN 1 AND 100000),
    byline             TEXT    NOT NULL DEFAULT '',
    uploader_identity  TEXT    NOT NULL,                  -- 44 chars
    is_public          INTEGER NOT NULL DEFAULT 0,        -- 0: 私有, 1: 公开
    created_at         TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- 抽卡机会表
CREATE TABLE IF NOT EXISTS draw_chances (
    identity          TEXT    PRIMARY KEY,               -- 24 chars
    server_signature  TEXT    NOT NULL,                   -- 服务器全局私钥签名
    owner_identity    TEXT    NOT NULL,                   -- 上传者 identity 44 chars
    is_claimed        INTEGER NOT NULL DEFAULT 0,         -- 0: 未领取, 1: 已领取
    consumed_at       TEXT,                               -- 消耗时间，NULL 表示未消耗
    created_at        TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_chances_owner
    ON draw_chances(owner_identity);
CREATE INDEX IF NOT EXISTS idx_chances_claimed
    ON draw_chances(is_claimed, consumed_at);

-- 评论表
CREATE TABLE IF NOT EXISTS comments (
    comment_id       TEXT    PRIMARY KEY,                -- 22-char 随机字符串 base64url
    card_public_key  TEXT    NOT NULL REFERENCES cards(public_key) ON DELETE CASCADE,
    comment_identity TEXT    NOT NULL,                    -- 8 chars（完整 identity 前 8 位）
    nickname         TEXT    NOT NULL CHECK (length(nickname) BETWEEN 1 AND 50),
    content          TEXT    NOT NULL CHECK (length(content) BETWEEN 1 AND 5000),
    reply_comment_id TEXT,                                -- 回复目标 comment_id，NULL 为顶层评论
    created_at       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_comments_card
    ON comments(card_public_key, created_at);

-- 黑名单表
CREATE TABLE IF NOT EXISTS blacklist (
    identity    TEXT    PRIMARY KEY,                      -- 完整 identity 44 chars
    reason      TEXT    NOT NULL DEFAULT '',
    created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
```

### 4.2 字段说明

- **server_config.id**: 通过 `CHECK (id = 1)` 约束确保只有一行，作为全局配置单例
- **cards.private_key**: PEM 格式的 secp256k1 私钥，永远不泄露给客户端
- **cards.is_public**: `0` 为私有（需身份验证），`1` 为公开（任何人可查看）
- **draw_chances.is_claimed**: 标记是否已被用户领取到本地
- **draw_chances.consumed_at**: 非 NULL 表示此机会已被用于抽取卡片
- **comments.reply_comment_id**: 自引用外键，支持嵌套回复（目前仅一层）

### 4.3 事务边界

| 操作 | 涉及表 | 事务说明 |
| --- | --- | --- |
| 上传卡片 | cards + draw_chances | INSERT card + 3 INSERT chances 在同一个事务 |
| 抽取卡片 | cards + draw_chances | 读取卡片 + UPDATE consumed_at 在同一个事务 |
| 领取机会 | draw_chances | 单行 UPDATE，隐式事务 |

---

## 5. API 端点

### 5.1 通用约定

- **基准路径**: `/api/v1`
- **请求体**: `Content-Type: application/json`
- **响应格式**: 成功返回 JSON 对象或数组；错误返回统一格式:

```json
{
  "error": "ERROR_CODE",
  "message": "人类可读的描述"
}
```

- **时间格式**: ISO 8601 UTC，如 `"2026-06-27T12:00:00.000Z"`

---

### 5.2 POST /api/v1/cards — 上传卡片

**请求体** (Zod 校验):

```typescript
const cardCreateSchema = z.object({
  title:   z.string().min(1).max(200),
  content: z.string().min(1).max(100000),   // 约 100KB
  byline:  z.string().max(100).default(''),
});
```

**处理流程**:

1. 校验请求体
2. 生成 secp256k1 密钥对 (crypto.generateKeyPairSync)
3. 生成 44-char uploader identity (crypto.randomBytes(32))
4. 生成 24-char chance identity x 3 (crypto.randomBytes(16) each)
5. 用服务器全局私钥为每个 chance identity 签名，消息格式 `JSON.stringify({ identity, role: "chance" })`
6. 事务内:
   - INSERT INTO cards
   - INSERT INTO draw_chances x 3
7. 返回 201

**响应 201**:

```json
{
  "card": {
    "publicKey": "压缩公钥 44 chars",
    "title": "标题",
    "content": "正文",
    "byline": "署名",
    "uploaderIdentity": "44 chars",
    "isPublic": false,
    "createdAt": "2026-06-27T12:00:00.000Z"
  },
  "privateKey": "PEM 格式私钥（客户端需保存）",
  "chances": [
    {
      "identity": "24 chars",
      "serverSignature": "base64url 签名"
    }
  ]
}
```

**错误**:

| 状态码 | error | 说明 |
| --- | --- | --- |
| 400 | VALIDATION_ERROR | 请求体字段超长/缺失 |
| 500 | INTERNAL_ERROR | 密钥生成或数据库写入失败 |

**速率限制**: 5 次 / 10 分钟（127.0.0.1 和 ::1 豁免）

---

### 5.3 GET /api/v1/cards/:publicKey — 查看卡片

**路径参数**:

- `publicKey`: 卡片公钥（44 字符 base64url）

**请求头（私有卡需要）**:

```
X-Identity:    <44-char-identity>
X-Role:        "uploader" | "visitor"
X-Signature:   <base64url-signature>
```

**处理流程**:

1. 查找 `publicKey` 对应的卡片
2. 如果未找到，返回 404
3. 如果卡片 `is_public !== 0`，直接返回（跳过验签）
4. 如果卡片为私有:
   a. 检查 X-Identity、X-Role、X-Signature 三个头是否齐全，不全则 401
   b. 构造消息 `JSON.stringify({ identity, role })`
   c. 用卡片公钥验签，失败则 403
   d. 通过则返回卡片内容

**响应 200**:

```json
{
  "publicKey": "44 chars",
  "title": "标题",
  "content": "正文（仅公开卡或验证通过后返回）",
  "byline": "署名",
  "isPublic": false,
  "createdAt": "2026-06-27T12:00:00.000Z"
}
```

**错误**:

| 状态码 | error | 说明 |
| --- | --- | --- |
| 400 | INVALID_KEY | publicKey 格式不合法（非 44 字符 base64url） |
| 404 | CARD_NOT_FOUND | 无此卡片 |
| 401 | MISSING_AUTH | 私有卡但缺少身份头 |
| 403 | FORBIDDEN | 签名验证失败 |

**速率限制**: 无限制

---

### 5.4 POST /api/v1/chances/claim — 领取抽卡机会

**请求体** (Zod 校验):

```typescript
const claimSchema = z.object({
  identity: z.string().length(44),   // uploader identity
});
```

**处理流程**:

1. 校验请求体
2. 查询 `draw_chances` 该 owner_identity 下 `is_claimed = 0 AND consumed_at IS NULL` 的记录
3. 如果没有可用机会，返回 404
4. 将所有未领取机会标记为 `is_claimed = 1`
5. 返回这些机会

**响应 200**:

```json
{
  "chances": [
    {
      "identity": "24 chars",
      "serverSignature": "base64url 签名"
    }
  ]
}
```

**错误**:

| 状态码 | error | 说明 |
| --- | --- | --- |
| 400 | VALIDATION_ERROR | identity 长度不对 |
| 404 | NO_CHANCES | 该 identity 无可领取机会 |

**速率限制**: 10 次 / 60 秒

---

### 5.5 POST /api/v1/draw — 抽取卡片（核心）

**请求体** (Zod 校验):

```typescript
const drawSchema = z.object({
  identity:        z.string().length(44),       // 上传者/领取者 identity
  chanceIdentity:  z.string().length(24),       // 要消耗的抽卡机会
  chanceSignature: z.string(),                   // 机会对应的服务器签名
  drawnKeys:       z.array(z.string()).optional().default([]), // 已抽取过的公钥列表
});
```

**处理流程**:

1. 校验请求体
2. 验证抽卡机会:
   - 查找 `draw_chances` WHERE `identity = chanceIdentity AND consumed_at IS NULL`
   - 验签 `chanceSignature` 使用服务器全局公钥（消息 `JSON.stringify({ identity: chanceIdentity, role: "chance" })`）
   - 若机会不存在、已消耗、或验签失败，返回 403
3. 选卡:
   - 从 `cards` 中选取 `is_public = 0 AND public_key NOT IN (drawnKeys)` 的 `public_key` 列表
   - 使用 `ORDER BY RANDOM() LIMIT 1` 选取一张（SQLite 的 `RANDOM()` 在 better-sqlite3 中可用）
   - 若没有可选卡片，返回 404
4. 生成 visitor 凭证:
   - 生成 44-char visitor identity (`crypto.randomBytes(32)`)
   - 用**卡片私钥**签名，消息 `JSON.stringify({ identity: visitorIdentity, role: "visitor" })`
5. 消耗机会:
   - 事务: UPDATE draw_chances SET `consumed_at = datetime('now')` WHERE identity = chanceIdentity
6. 返回卡片与凭证

**响应 200**:

```json
{
  "card": {
    "publicKey": "44 chars",
    "title": "标题",
    "content": "正文",
    "byline": "署名",
    "isPublic": false,
    "createdAt": "2026-06-27T12:00:00.000Z"
  },
  "visitorIdentity": "44 chars",
  "visitorSignature": "base64url 签名（卡片私钥签名）"
}
```

**关键要点**:

- 选卡和消耗机会在同一个 SQLite 事务中执行
- `ORDER BY RANDOM()` 使用 SQLite 内置的随机排序，确保均匀分布
- drawnKeys 由客户端提供，避免重复抽到同一张卡
- 不会抽到公开卡（`is_public != 0`）

**错误**:

| 状态码 | error | 说明 |
| --- | --- | --- |
| 400 | VALIDATION_ERROR | 请求体校验失败 |
| 403 | INVALID_CHANCE | 抽卡机会无效/已消耗/签名不匹配 |
| 404 | NO_CARDS_AVAILABLE | 无可抽取的卡片 |

**速率限制**: 30 次 / 60 秒

---

### 5.6 POST /api/v1/cards/:publicKey/comments — 添加评论

**路径参数**:

- `publicKey`: 要评论的卡片公钥

**请求头**:

```
X-Identity:    <44-char-identity>
X-Role:        "uploader" | "visitor"
X-Signature:   <base64url-signature>
```

**请求体** (Zod 校验):

```typescript
const commentCreateSchema = z.object({
  nickname: z.string().min(1).max(50),
  content:  z.string().min(1).max(5000),
  replyCommentId: z.string().optional(),  // 回复某条评论
});
```

**处理流程**:

1. 校验路径参数 publicKey（44 字符）
2. 校验请求体
3. 验证身份:
   - 构造消息 `JSON.stringify({ identity: X-Identity, role: X-Role })`
   - 使用卡片公钥验签
   - 验签失败返回 403
4. 取 `X-Identity` 前 8 字符作为 `comment_identity`
5. 查黑名单: 如果 `comment_identity` 在黑名单中，返回 403
6. 生成 22-char commentId: `base64url(crypto.randomBytes(16))` 取前 22 字符（或重新生成至 22 字符，因为它原本是 24 字符）
   - 实际做法: 生成 16 随机字节 → base64url → 22 字符（取前 22 或重新生成长度刚好为 22 的）
   - 更简单: 生成 17 随机字节 → base64url → 结果约为 22-23 字符，截取或直接使用，确保唯一
   - 推荐: `base64url(crypto.randomBytes(16)).slice(0, 22)`，碰撞概率可忽略
7. INSERT 评论
8. 返回 201

**响应 201**:

```json
{
  "commentId": "22 chars",
  "cardPublicKey": "44 chars",
  "commentIdentity": "8 chars",
  "nickname": "昵称",
  "content": "评论内容",
  "replyCommentId": null,
  "createdAt": "2026-06-27T12:00:00.000Z"
}
```

**错误**:

| 状态码 | error | 说明 |
| --- | --- | --- |
| 400 | VALIDATION_ERROR | 请求体/路径参数校验失败 |
| 403 | FORBIDDEN | 签名验证失败或 identity 在黑名单中 |
| 404 | CARD_NOT_FOUND | 卡片不存在 |

**速率限制**: 20 次 / 60 秒

---

### 5.7 GET /api/v1/cards/:publicKey/comments — 获取评论（分页）

**路径参数**:

- `publicKey`: 卡片公钥

**查询参数**:

| 参数 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| cursor | string | — | 游标，上次返回的最后一条 `createdAt` 值（ISO 8601） |
| limit | number | 20 | 返回条数，最大 100 |

**处理流程**:

1. 校验参数
2. 查询 `comments` 按 `created_at` 降序，`limit + 1` 条（用于判断是否还有下一页）
3. 如果 `cursor` 不为空，附加条件 `created_at < cursor`
4. 组装返回

**响应 200**:

```json
{
  "comments": [
    {
      "commentId": "22 chars",
      "cardPublicKey": "44 chars",
      "commentIdentity": "8 chars",
      "nickname": "昵称",
      "content": "评论内容",
      "replyCommentId": null,
      "createdAt": "2026-06-27T12:00:00.000Z"
    }
  ],
  "nextCursor": "2026-06-27T11:00:00.000Z",
  "hasMore": true
}
```

如果 `hasMore` 为 `false`，`nextCursor` 不返回。

**错误**:

| 状态码 | error | 说明 |
| --- | --- | --- |
| 400 | VALIDATION_ERROR | 参数校验失败 |
| 404 | CARD_NOT_FOUND | 卡片不存在（应先查卡片） |

**速率限制**: 无限制

---

### 5.8 设为公开 (make-public)

**方式**: 独立后端脚本 `scripts/make-public.mjs`

**不暴露 API 或前端入口**，仅限管理员通过命令行执行。

**脚本内容**:

```bash
node scripts/make-public.mjs <publicKey>
```

**功能**:

```javascript
// scripts/make-public.mjs
import Database from 'better-sqlite3';

const db = new Database(process.env.DB_PATH || './data/knowledgecards.db');
const publicKey = process.argv[2];
if (!publicKey || publicKey.length !== 44) {
  console.error('用法: node scripts/make-public.mjs <44-char-publicKey>');
  process.exit(1);
}

const result = db.prepare('UPDATE cards SET is_public = 1 WHERE public_key = ?').run(publicKey);
if (result.changes === 0) {
  console.error('未找到该卡片');
  process.exit(1);
}
console.log(`卡片 ${publicKey} 已设为公开`);
db.close();
```

---

## 6. 速率限制

### 6.1 实现方式

- **策略**: 内存滑动窗口（基于 IP）
- **数据结构**: `Map<IP, { timestamps: number[] }>`
- **清理**: 每次请求时剔除窗口外的旧时间戳
- **SQLite 存储**: 不涉及，纯内存

### 6.2 限制规则

| 路径 | 窗口大小 | 最大次数 | 豁免 |
| --- | --- | --- | --- |
| POST /api/v1/cards | 600 秒 | 5 | 127.0.0.1, ::1 |
| POST /api/v1/draw | 60 秒 | 30 | — |
| POST /api/v1/chances/claim | 60 秒 | 10 | — |
| POST /api/v1/cards/:key/comments | 60 秒 | 20 | — |
| 所有其他路径 | 60 秒 | 120 | —（全局兜底） |

### 6.3 响应头

所有被限流的请求返回 429，body 为:

```json
{
  "error": "RATE_LIMITED",
  "message": "请求过于频繁，请稍后再试"
}
```

同时附带响应头:

```
Retry-After: <seconds>
X-RateLimit-Limit: <max_requests>
X-RateLimit-Remaining: <remaining>
X-RateLimit-Reset: <unix_timestamp>
```

### 6.4 伪代码

```typescript
function rateLimiter(windowMs: number, maxRequests: number, whitelist?: string[]) {
  const hits = new Map<string, number[]>();

  return (c: Context, next: () => Promise<void>) => {
    const ip = c.req.header('x-forwarded-for') || c.req.raw.ip || 'unknown';
    if (whitelist?.includes(ip)) return next();

    const now = Date.now();
    const timestamps = (hits.get(ip) || []).filter(t => now - t < windowMs);
    timestamps.push(now);
    hits.set(ip, timestamps);

    if (timestamps.length > maxRequests) {
      c.res.headers.set('Retry-After', String(Math.ceil(windowMs / 1000)));
      return c.json({ error: 'RATE_LIMITED', message: '请求过于频繁，请稍后再试' }, 429);
    }
    return next();
  };
}
```

---

## 7. 服务器启动流程

### 7.1 步骤

1. **加载配置**: 读取环境变量（端口、数据库路径等），无环境变量则使用默认值
2. **初始化数据库连接**: 创建 better-sqlite3 实例，启用 WAL 模式
3. **运行建表 DDL**: 执行 `schema.ts` 中的 `CREATE TABLE IF NOT EXISTS`
4. **初始化服务器密钥**:
   - 查询 `server_config` 表
   - 如果无记录，生成 secp256k1 密钥对，写入 `server_config`
   - 如果有记录，加载已有密钥
5. **注册中间件**（顺序重要）:
   - 全局错误处理 (error-handler)
   - 全局兜底速率限制 (120/60s)
   - 各路由特定速率限制
6. **注册路由**: 挂载 6 个端点
7. **启动 HTTP 服务**: `serve(app)`

### 7.2 入口代码框架

```typescript
// src/index.ts
import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { pinoLogger } from './middleware/logger';
import { errorHandler } from './middleware/error-handler';
import { initDatabase, closeDatabase } from './db/connection';
import { initSchema } from './db/schema';
import { initServerKey } from './crypto/keys';
import { globalRateLimiter } from './middleware/rate-limiter';
import { cardRoutes } from './routes/cards';
import { chanceRoutes } from './routes/chances';
import { drawRoutes } from './routes/draw';
import { commentRoutes } from './routes/comments';

const app = new Hono();

// 中间件
app.onError(errorHandler);
app.use('*', pinoLogger);
app.use('*', globalRateLimiter);

// 路由
app.route('/api/v1', cardRoutes);
app.route('/api/v1', chanceRoutes);
app.route('/api/v1', drawRoutes);
app.route('/api/v1', commentRoutes);

// 启动
const port = parseInt(process.env.PORT || '3000', 10);
initDatabase();
initSchema();
initServerKey();

console.log(`Server starting on port ${port}`);
serve({ fetch: app.fetch, port });
```

---

## 8. 安全注意事项

### 8.1 私钥保护

- 卡片私钥（PEM）仅存储在服务器 SQLite 数据库中
- 上传卡片后，私钥通过 API 响应一次性下发给客户端，服务器不再保留明文副本用于下发（但保留在数据库作为签名 visitor 凭证用）
- 服务器全局私钥一旦生成不可更改（除非手动删除 server_config 行）
- 数据库文件权限应设为 `600`，仅服务器进程可读写

### 8.2 签名验证

- 所有涉及身份验证的操作必须验签
- 验签失败立即返回 403，不泄露具体原因（防止枚举攻击）
- visitor 角色签名由服务器在抽卡时生成，客户端不应自行构造

### 8.3 黑名单

- 黑名单基于 `comment_identity`（8 字符），取自完整 identity 的前 8 字符
- 黑名单在评论接口的请求处理中校验，阻止被屏蔽用户继续评论
- 黑名单不阻止查看卡片

### 8.4 输入校验

- 所有用户输入经过 Zod 校验
- `content` 最大 100KB，防止大文本攻击
- 所有路径参数（publicKey）校验长度和 base64url 字符集
- 评论内容最大 5000 字符

### 8.5 速率限制

- 上传卡片接口严格限频（5 次/10 分钟），防止批量垃圾卡片
- 抽取卡片接口限频（30 次/60 秒），防止遍历攻击
- 全局兜底 120 次/60 秒，防止其他未覆盖路径被滥用
- localhost 豁免仅限上传卡片接口

### 8.6 数据库安全

- 使用参数化查询，禁止字符串拼接 SQL
- better-sqlite3 默认不支持多语句执行（防止 SQL 注入）
- WAL 模式提升并发性能

### 8.7 其他

- 不暴露 `make-public` 功能到 API，仅限脚本操作
- 响应中不返回私钥（除上传卡片首次响应外）
- 错误信息不包含堆栈跟踪（生产环境）
- 使用 `X-Forwarded-For` 头获取真实 IP（部署在反向代理后时）

---

## 9. 错误码汇总

| HTTP 状态码 | error | 说明 |
| --- | --- | --- |
| 400 | VALIDATION_ERROR | 请求体/参数校验不通过 |
| 400 | INVALID_KEY | publicKey 格式不合法 |
| 401 | MISSING_AUTH | 私有卡缺少身份验证头 |
| 403 | FORBIDDEN | 签名验证失败 |
| 403 | INVALID_CHANCE | 抽卡机会无效或已消耗 |
| 403 | BLACKLISTED | identity 在黑名单中 |
| 404 | CARD_NOT_FOUND | 卡片不存在 |
| 404 | NO_CHANCES | 无可领取的抽卡机会 |
| 404 | NO_CARDS_AVAILABLE | 无可抽取的卡片 |
| 429 | RATE_LIMITED | 请求过于频繁 |
| 500 | INTERNAL_ERROR | 服务器内部错误 |

### 统一错误响应格式

```json
{
  "error": "ERROR_CODE",
  "message": "人类可读的描述信息"
}
```

---

## 10. package.json 关键依赖

```json
{
  "name": "knowledgecards-backend",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "tsx watch src/index.ts",
    "start": "node --import tsx src/index.ts",
    "make-public": "node scripts/make-public.mjs"
  },
  "dependencies": {
    "@hono/node-server": "^1.13.0",
    "better-sqlite3": "^11.0.0",
    "hono": "^4.0.0",
    "pino": "^9.0.0",
    "pino-pretty": "^11.0.0",
    "zod": "^3.23.0"
  },
  "devDependencies": {
    "@types/better-sqlite3": "^7.6.0",
    "@types/node": "^20.0.0",
    "tsx": "^4.0.0",
    "typescript": "^5.5.0"
  }
}
```

### 依赖说明

| 包名 | 用途 |
| --- | --- |
| `hono` | HTTP 框架，路由与中间件 |
| `@hono/node-server` | Hono 的 Node.js HTTP 适配器 |
| `better-sqlite3` | SQLite 数据库驱动（同步 API） |
| `zod` | 运行时数据校验 |
| `pino` | 结构化日志 |
| `pino-pretty` | 开发环境日志美化 |
| `tsx` | TypeScript 直接执行（开发与启动） |
| `typescript` | 类型检查 |
| `@types/better-sqlite3` | better-sqlite3 类型定义 |
| `@types/node` | Node.js 类型定义 |

---

> **文档版本**: 1.0.0
> **最后更新**: 2026-06-27
> **说明**: 本文档为知识卡片交换系统后端的完整设计，涵盖密码学、数据模型、API 接口、安全策略等全部细节，开发者可据此直接实现。
