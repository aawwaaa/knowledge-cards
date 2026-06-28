# Backend Delta — 前端适配指南

当前后端已经完整实现，但接口路径、请求/响应格式与 `sum-frontend.md §12` 中的约定存在差异。以下逐项列出前端需要修改的地方。

---

## 1. 基础路径

| 约定 | 实际 |
|------|------|
| `/api/*` | `/api/v1/*` |

**改动**: 前端 Vite proxy 已经配了 `/api` → `localhost:3000`，所以只需将 API 调用路径从 `/api/...` 改为 `/api/v1/...`，或者调整 proxy target。

---

## 2. 缺少的端点

### 不存在：`GET /api/v1/cards/public?limit=&offset=`

前端 HomePage 依赖此接口列举公开卡片。后端**未实现**。需要后端补充。

**预期响应（供后端开发参考）：**
```json
{
  "cards": [
    {
      "publicKey": "...",
      "title": "...",
      "content": "...",
      "byline": "...",
      "isPublic": true,
      "createdAt": "2026-06-27T..."
    }
  ]
}
```

---

### 不存在：`POST /api/v1/cards/:publicKey/auth`

前端 CardViewPage 用此接口通过 POST body 传递身份信息来认证。后端**未实现**——认证通过 `GET` + 请求头完成（见 §4）。

---

## 3. 路径差异

| 方法 | 前端约定 | 后端实际 |
|------|---------|---------|
| POST | `/api/cards/draw` | `/api/v1/draw` |

前端 /draw 页调 `POST /api/cards/draw`，后端在 `/api/v1/draw`。**路径前缀 + 路径本身都不一致。**

---

## 4. 认证方式差异（关键）

### 4.1 获取卡片 & 私有卡认证

| 方面 | 前端约定 | 后端实际 |
|------|---------|---------|
| 方法 | `POST /api/cards/:publicKey/auth` | `GET /api/v1/cards/:publicKey` |
| 认证载体 | POST body `{ identity, role, signature }` | 请求头 `X-Identity`, `X-Role`, `X-Signature` |

**前端改动**：放弃使用 `POST /auth`，改为：
1. 构造签名
2. `GET /api/v1/cards/:publicKey` 并在请求头中设置：
   - `X-Identity`: 44 字符 identity
   - `X-Role`: `"uploader"` 或 `"visitor"`
   - `X-Signature`: 签名字符串

### 4.2 发表评论

| 方面 | 前端约定 | 后端实际 |
|------|---------|---------|
| 请求体 | `{ identity, nickname, content, replyTo? }` | `{ nickname, content, replyCommentId? }` |
| 认证方式 | 没有 | 请求头 `X-Identity`, `X-Role`, `X-Signature` |

**前端改动**：
1. 请求体去掉 `identity` 字段
2. 请求体字段名 `replyTo` → `replyCommentId`
3. 额外在请求头中传递 `X-Identity`, `X-Role`, `X-Signature`

---

## 5. 请求体字段差异

| 端点 | 前端发送 | 后端期望 |
|------|---------|---------|
| `POST /cards` | `{ title, content, author }` | `{ title, content, byline }` |
| `POST /draw` | `{ identity, chanceIdentity, chanceSignature, drawnKeys }` | `{ identity, chanceIdentity, chanceSignature, drawnKeys }` ✅ **一致** |
| `POST /.../comments` | `{ identity, nickname, content, replyTo }` | `{ nickname, content, replyCommentId }` |

**前端改动**：
- 创建卡片: `author` → `byline`
- 发表评论: `replyTo` → `replyCommentId`，去掉 `identity`

---

## 6. 响应体字段差异

### 6.1 创建卡片 `POST /cards`

前端期望（扁平）：
```json
{
  "publicKey": "hex...",
  "privateKey": "hex...",
  "identity": "44-char...",
  "isPublic": true,
  "chances": [
    { "identity": "...", "signature": "..." }
  ]
}
```

后端实际（嵌套）：
```json
{
  "card": {
    "publicKey": "...",
    "title": "...",
    "content": "...",
    "byline": "...",
    "isPublic": true,
    "createdAt": "2026-..."
  },
  "privateKey": "PEM...",
  "chances": [
    { "identity": "...", "serverSignature": "..." }
  ]
}
```

**差异点**：
| 字段 | 前端 | 后端 |
|------|------|------|
| 顶层结构 | 扁平 | `{ card: {...}, privateKey, chances }` |
| `author` / `byline` | `author` | `byline` |
| `identity` (uploader) | 顶层字段 | **不在响应中** ⚠️ |
| `isPublic` | 顶层字段 | `card.isPublic` |
| `chances[].signature` | `signature` | `serverSignature` |
| `createdAt` | 无 | `card.createdAt` |

**前端改动**：
1. 解嵌套: `response.card.publicKey`, `response.card.title` 等
2. 字段名 `author` → `byline`
3. `serverSignature` → `signature`（读后端 `serverSignature` 映射到前端 `signature`）
4. `identity` (uploader identity, 44 字符) **后端未返回**——需后端补充或前端通过密钥对自行生成

### 6.2 获取卡片 `GET /cards/:publicKey`

前端约定：
```json
{ "isPublic": true, "title": "...", "content": "...", "author": "...", "uploaderIdentity": "..." }
```

后端实际：
```json
{ "publicKey": "...", "title": "...", "content": "...", "byline": "...", "isPublic": true, "createdAt": "..." }
```

**差异点**：
| 字段 | 前端 | 后端 |
|------|------|------|
| `author` | `author` | `byline` |
| `uploaderIdentity` | 包含 | **无此字段** ⚠️ |
| 额外字段 | — | `publicKey`, `createdAt` |

**前端改动**：字段名 `author` → `byline`，`uploaderIdentity` 从本地 store 获取

### 6.3 抽取卡片 `POST /draw`

前端约定：
```json
{
  "card": { "publicKey", "privateKey", "title", "content", "author", "uploaderIdentity" },
  "visitorIdentity": "...",
  "visitorSignature": "..."
}
```

后端实际：
```json
{
  "card": { "publicKey", "title", "content", "byline", "isPublic", "createdAt" },
  "visitorIdentity": "...",
  "visitorSignature": "..."
}
```

**差异点**：
| 字段 | 前端 | 后端 |
|------|------|------|
| `card.privateKey` | 必须有 | **没有** ⚠️ 后端需补充 |
| `card.author` | `author` | `byline` |
| `card.uploaderIdentity` | 必须有 | **没有** ⚠️ |
| `card.isPublic` | 无 | 有 |
| `card.createdAt` | 无 | 有 |

**前端改动**：字段名 `author` → `byline`；`card.privateKey` 后端缺失需补充

### 6.4 领取机会 `POST /chances/claim`

前端约定：
```json
{ "chances": [{ "identity": "...", "signature": "...", "used": false }] }
```

后端实际：
```json
{ "chances": [{ "identity": "...", "serverSignature": "..." }] }
```

**差异点**：
| 字段 | 前端 | 后端 |
|------|------|------|
| `signature` | `signature` | `serverSignature` |
| `used` | 有 | 没有（未使用的才会返回，已使用的已从 DB 删除） |

**前端改动**：读 `serverSignature` 映射为 `signature`，`used` 默认 `false`

### 6.5 评论列表 `GET /cards/:publicKey/comments`

前端约定：
```json
{ "comments": [{ "commentId", "identity", "nickname", "content", "replyTo?" }] }
```

后端实际：
```json
{
  "comments": [
    {
      "commentId": "...",
      "cardPublicKey": "...",
      "commentIdentity": "...",
      "nickname": "...",
      "content": "...",
      "replyCommentId": "..." | null,
      "createdAt": "..."
    }
  ],
  "nextCursor": "..."?,   // 有 hasMore 时存在
  "hasMore": false
}
```

**差异点**：
| 字段 | 前端 | 后端 |
|------|------|------|
| `identity` | `identity` | `commentIdentity` |
| `replyTo` | `replyTo?` (可选) | `replyCommentId` (string \| null，始终存在) |
| 额外字段 | — | `cardPublicKey`, `createdAt` |
| 分页 | 无 | `nextCursor?`, `hasMore` |

**前端改动**：字段映射 `commentIdentity` → `identity`，`replyCommentId` → `replyTo`，注意分页参数

### 6.6 发表评论 `POST /cards/:publicKey/comments`

前端约定：
```json
{ "comment": { "commentId", "identity", "nickname", "content", "replyTo?" } }
```

后端实际：**扁平**返回 CommentResponse（没有 `{ comment: ... }` 包装）

**前端改动**：读顶层对象而非 `response.comment`

---

## 7. 错误响应格式

前端约定：
```json
{ "error": { "code": "CARD_NOT_FOUND", "message": "..." } }
```

后端实际：
```json
{ "error": "CARD_NOT_FOUND", "message": "..." }
```

`error` 是字符串而不是对象。前端 `api.ts` 中 `ApiError` 构造需改为：
```typescript
body.error?.code  → body.error
body.error?.message → body.message
```

---

## 8. 字段映射总结表

| 领域 | 前端字段（改用） | 后端字段 |
|------|-----------------|---------|
| 卡片创建请求 | `byline` | `byline` |
| 卡片响应 | `byline` | `byline` |
| 评论创建请求 | `replyCommentId` | `replyCommentId` |
| 评论列表响应 | `commentIdentity` | `commentIdentity` |
| 评论列表响应 | `replyCommentId` | `replyCommentId` |
| 机会响应 | `serverSignature` → `signature` | `serverSignature` |
| 错误响应 | `error` (string) | `error` (string) |
| 错误响应 | `message` | `message` |

---

## 9. 前端需要做的修改清单

### 高优先级 (直接影响运行)
- [ ] **base path**: API 调用 `/api/...` → `/api/v1/...`
- [ ] **draw endpoint**: `POST /cards/draw` → `POST /draw`
- [ ] **error format**: 解构 `body.error` 从对象改为字符串
- [ ] **auth 机制**: 放弃 `POST /auth`，改用 `GET + X-Identity/X-Role/X-Signature` 请求头
- [ ] **创建卡片响应**: 解嵌套 `response.card.*`，字段名 `author` → `byline`
- [ ] **评论创建**: 请求体去 `identity`，`replyTo` → `replyCommentId`，加请求头认证
- [ ] **评论列表**: `commentIdentity` → `identity`，`replyCommentId` → `replyTo`

### 中优先级 (功能缺失)
- [ ] **`GET /cards/public` 不存在** — 需后端补充，HomePage 无法加载公开卡片
- [ ] **`POST /cards/:publicKey/auth` 不存在** — 用 GET + headers 替代
- [ ] **Draw 响应缺 `card.privateKey`** — 需后端补充才能入库存储
- [ ] **创建卡片响应缺 `uploaderIdentity`** — 需后端补充

### 低优先级 (回退不影响核心流程)
- [ ] **机会 `serverSignature` → `signature`** 字段映射
- [ ] **评论响应** 去掉 `{ comment: ... }` 包装
- [ ] **分页字段** `nextCursor`, `hasMore` 前端可忽略或将来使用
