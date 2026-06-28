# 知识卡片交换系统 — 前端完整设计文档

> 版本: 1.0  
> 技术栈: React 18+ SPA, React Router v6, Zustand + persist, react-markdown + remark-gfm (禁止 HTML), Vite

---

## 目录

1. [项目概述](#1-项目概述)
2. [技术栈与依赖](#2-技术栈与依赖)
3. [目录结构](#3-目录结构)
4. [路由设计](#4-路由设计)
5. [组件树](#5-组件树)
6. [Zustand Store 设计](#6-zustand-store-设计)
7. [客户端签名方案](#7-客户端签名方案)
8. [导出文件格式](#8-导出文件格式)
9. [页面详细交互规格](#9-页面详细交互规格)
   - [HomePage](#91-homepage)
   - [UploadPage](#92-uploadpage)
   - [CardViewPage](#93-cardviewpage)
   - [DrawPage](#94-drawpage)
   - [MyCardsPage](#95-mycardspage)
   - [LibraryPage](#96-librarypage)
   - [ChancesPage](#97-chancespage)
   - [ImportPage](#98-importpage)
   - [ExportPage](#99-exportpage)
10. [通用行为与边界状态](#10-通用行为与边界状态)
11. [localStorage 结构](#11-localstorage-结构)
12. [API 接口约定](#12-api-接口约定)
13. [样式与设计注意事项](#13-样式与设计注意事项)
14. [错误处理与安全](#14-错误处理与安全)

---

## 1. 项目概述

知识卡片交换系统是一个基于公私钥签名验证所有权和访问权的 Web 应用。用户上传知识卡片后获得抽取机会，用机会随机抽取他人的卡片。所有访问权限通过签名机制控制，不依赖传统账号密码。

核心原则:

- 上传者持有私钥，拥有对自己卡片的所有控制权
- 访问者通过签名获得指定卡片的查看权限
- 抽取机会由服务器签名颁发，不可伪造
- 所有数据在客户端通过 localStorage 持久化，支持导入导出

---

## 2. 技术栈与依赖

### 2.1 核心框架

| 技术 | 版本 | 用途 |
| --- | --- | --- |
| React | ^18.2 | UI 框架 |
| React DOM | ^18.2 | DOM 渲染 |
| React Router DOM | ^6.20 | 客户端路由 |
| Vite | ^5.0 | 构建工具 |
| TypeScript | ^5.3 | 类型检查 |

### 2.2 状态管理

| 库 | 版本 | 用途 |
| --- | --- | --- |
| Zustand | ^4.4 | 全局状态管理 |
| zustand/middleware (persist) | 内置 | localStorage 自动同步 |

### 2.3 Markdown 渲染

| 库 | 版本 | 用途 |
| --- | --- | --- |
| react-markdown | ^9.0 | Markdown 渲染 |
| remark-gfm | ^4.0 | GFM 扩展支持(表格, 任务列表等) |

> 重要: react-markdown 的 `rehypePlugins` 中**禁止**使用 `rehype-raw` 或任何允许原始 HTML 的插件。用户输入的 Markdown 中所有 HTML 标签必须被转义或剥离。

### 2.4 密码学

| 库 | 版本 | 用途 |
| --- | --- | --- |
| @noble/curves | ^1.3 | 纯 JS 实现 secp256k1 椭圆曲线签名 |

这是唯一可在浏览器环境使用的 secp256k1 实现。Node.js 的 `crypto` 模块不可用。

### 2.5 辅助库

| 库 | 版本 | 用途 |
| --- | --- | --- |
| uuid | ^9.0 | 生成 identity 和 comment_id |
| dayjs | ^1.11 | 日期格式化 |

### 2.6 Vite 配置要点

```typescript
// vite.config.ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
    },
  },
});
```

开发时 Vite 代理转发 `/api/*` 到后端服务器。生产环境通过 Nginx 或同类工具处理跨域。

---

## 3. 目录结构

```
src/
├── main.tsx                      # 入口文件
├── App.tsx                       # 根组件, 挂载路由
├── vite-env.d.ts
│
├── routes/
│   └── index.tsx                 # 路由定义（createBrowserRouter）
│
├── layouts/
│   └── MainLayout.tsx            # Header + <Outlet /> 布局
│
├── pages/
│   ├── HomePage.tsx              # 首页
│   ├── UploadPage.tsx            # 上传卡片
│   ├── CardViewPage.tsx          # 查看卡片
│   ├── DrawPage.tsx              # 抽卡
│   ├── MyCardsPage.tsx           # 我上传的卡片
│   ├── LibraryPage.tsx           # 我抽取的卡片库
│   ├── ChancesPage.tsx           # 我的抽取机会
│   ├── ImportPage.tsx            # 导入
│   └── ExportPage.tsx            # 导出
│
├── components/
│   ├── Header.tsx                # 顶部导航栏
│   ├── MarkdownRenderer.tsx      # react-markdown 封装组件
│   ├── CommentSection.tsx        # 评论区组件
│   ├── AuthGate.tsx              # 认证控制组件（公开/私有切换）
│   ├── CardPreview.tsx           # 卡片预览卡片（列表项用）
│   ├── ChanceItem.tsx            # 机会条目组件
│   ├── ImportPreview.tsx         # 导入预览组件
│   ├── ExportSelector.tsx        # 导出选择组件
│   └── shared/
│       ├── LoadingSpinner.tsx    # 加载中指示器
│       ├── ErrorMessage.tsx      # 错误信息展示
│       └── EmptyState.tsx        # 空状态展示
│
├── stores/
│   └── useCardStore.ts           # Zustand 全局 store
│
├── services/
│   ├── api.ts                    # API 封装（fetch 请求）
│   └── crypto.ts                 # 密码学操作（签名等）
│
├── utils/
│   ├── format.ts                 # 格式化工具
│   ├── parser.ts                 # 导入导出解析器
│   ├── constants.ts              # 常量定义
│   └── storage.ts                # localStorage 辅助函数
│
└── types/
    └── index.ts                  # 全局 TypeScript 类型定义
```

---

## 4. 路由设计

使用 `createBrowserRouter` (React Router v6.4+ 推荐方式):

```typescript
// src/routes/index.tsx
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import MainLayout from '../layouts/MainLayout';
import HomePage from '../pages/HomePage';
import UploadPage from '../pages/UploadPage';
// ... 其他页面

const router = createBrowserRouter([
  {
    path: '/',
    element: <MainLayout />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'upload', element: <UploadPage /> },
      { path: 'cards/:publicKey', element: <CardViewPage /> },
      { path: 'draw', element: <DrawPage /> },
      { path: 'my-cards', element: <MyCardsPage /> },
      { path: 'library', element: <LibraryPage /> },
      { path: 'chances', element: <ChancesPage /> },
      { path: 'import', element: <ImportPage /> },
      { path: 'export', element: <ExportPage /> },
    ],
  },
]);
```

### 路由表

| 路径 | 页面 | 说明 |
| --- | --- | --- |
| `/` | HomePage | 首页, 导航入口 |
| `/upload` | UploadPage | 上传新卡片 |
| `/cards/:publicKey` | CardViewPage | 查看单张卡片, 需处理公开/私有 |
| `/draw` | DrawPage | 随机抽取卡片 |
| `/my-cards` | MyCardsPage | 列出我上传的所有卡片 |
| `/library` | LibraryPage | 列出我抽取的所有卡片 |
| `/chances` | ChancesPage | 显示和管理抽取机会 |
| `/import` | ImportPage | 从文件导入卡片/机会 |
| `/export` | ExportPage | 导出卡片/机会到文件 |

---

## 5. 组件树

完整的组件层级关系:

```
<App>
  └── <RouterProvider router={router}>
        └── <MainLayout>
              ├── <Header>
              │     ├── Logo / 标题
              │     └── <NavLink> 列表 (首页, 上传, 抽卡, 我的卡片, 库, 机会, 导入, 导出)
              │
              └── <Outlet />   ← 路由出口, 渲染当前页面组件
                    │
                    ├── <HomePage>
                    │     ├── 欢迎区域
                    │     ├── 快速入口卡片 (上传 / 抽卡 / 查看 / ...)
                    │     ├── <CardPreview />  × N  (最近上传的公开卡片)
                    │     └── <EmptyState />   (无公开卡片时)
                    │
                    ├── <UploadPage>
                    │     ├── <form>
                    │     │     ├── <input> 标题 (必填)
                    │     │     ├── <textarea> Markdown 正文 (必填)
                    │     │     └── <input> 署名 (可选)
                    │     ├── <button type="submit"> 上传
                    │     ├── <LoadingSpinner />  (上传中)
                    │     ├── <ErrorMessage />    (上传失败)
                    │     └── 成功区域 (醒目展示 identity, 复制按钮, 下载按钮, 机会自动claim)
                    │
                    ├── <CardViewPage>
                    │     ├── <AuthGate />       (决定是否允许查看)
                    │     │     ├── 公开内容: 直接渲染
                    │     │     └── 私有内容: 角色选择 (上传者/访问者)
                    │     │           ├── 上传者认证: 从 localStorage 取私钥签名
                    │     │           └── 访问者认证: 从 localStorage 取 visitorIdentity + visitorSignature
                    │     ├── <MarkdownRenderer />  (卡片主体)
                    │     ├── 元数据 (公钥, 上传者, 日期等)
                    │     └── <CommentSection />
                    │           ├── 认证状态检查
                    │           ├── <form> (nickname, content, reply_to)
                    │           ├── 黑名单错误提示
                    │           └── 评论列表
                    │
                    ├── <DrawPage>
                    │     ├── 剩余机会数展示
                    │     ├── <button> 抽卡
                    │     ├── <LoadingSpinner />  (抽卡中)
                    │     ├── <EmptyState />      (卡片池为空)
                    │     ├── <ErrorMessage />    (抽卡失败)
                    │     └── 抽卡结果
                    │           ├── <MarkdownRenderer />
                    │           └── 操作按钮 (查看完整 / 入库)
                    │
                    ├── <MyCardsPage>
                    │     ├── <CardPreview /> × N  (列表)
                    │     ├── <EmptyState />       (无上传)
                    │     ├── <LoadingSpinner />
                    │     └── <ErrorMessage />
                    │
                    ├── <LibraryPage>
                    │     ├── <CardPreview /> × N  (列表)
                    │     ├── <EmptyState />       (无抽取)
                    │     ├── <LoadingSpinner />
                    │     └── <ErrorMessage />
                    │
                    ├── <ChancesPage>
                    │     ├── <ChanceItem /> × N   (列表)
                    │     ├── <EmptyState />       (无机会)
                    │     └── 操作按钮 (刷新, 使用)
                    │
                    ├── <ImportPage>
                    │     ├── <input type="file" accept=".txt" />
                    │     ├── <ImportPreview />    (解析结果预览)
                    │     ├── 确认导入按钮
                    │     ├── <LoadingSpinner />
                    │     └── <ErrorMessage />    (解析错误)
                    │
                    └── <ExportPage>
                          ├── 筛选 Tab (卡片/机会/全部)
                          ├── <ExportSelector />   (勾选列表)
                          └── 下载按钮
```

### 共享组件规格

#### LoadingSpinner

```typescript
// src/components/shared/LoadingSpinner.tsx
interface LoadingSpinnerProps {
  text?: string;        // 默认 "加载中..."
  size?: 'sm' | 'md' | 'lg';
}
```

- 居中的旋转动画 + 提示文字
- 半透明遮罩层可选（由调用方控制父容器样式）

#### ErrorMessage

```typescript
// src/components/shared/ErrorMessage.tsx
interface ErrorMessageProps {
  message: string;
  code?: string;         // 可选的错误码
  onRetry?: () => void;  // 重试回调，提供时显示"重试"按钮
}
```

- 红色/橙色警示样式
- 显示错误消息
- 有 onRetry 时显示重试按钮

#### EmptyState

```typescript
// src/components/shared/EmptyState.tsx
interface EmptyStateProps {
  icon?: string;         // emoji 或图标
  title: string;         // 主标题
  description?: string;  // 辅助说明
  actionText?: string;   // 操作按钮文字
  onAction?: () => void; // 操作按钮回调
}
```

- 居中展示
- 引导用户进行下一步操作

---

## 6. Zustand Store 设计

### 6.1 完整 TypeScript 类型定义

```typescript
// src/types/index.ts

/** 卡片数据结构 */
interface Card {
  /** 卡片的公钥 (base64 编码) */
  publicKey: string;
  /** 卡片的私钥 (base64 编码), 仅上传者持有 */
  privateKey: string;
  /** 卡片标题 */
  title: string;
  /** Markdown 正文 */
  content: string;
  /** 署名 (可选) */
  author?: string;
  /** 此卡片在服务器端是否为公开 */
  isPublic: boolean;
  /** 上传者的 identity (44 字符) */
  uploaderIdentity: string;
  /** 上传者的签名 { role: "uploader", signature } */
  uploaderSignature?: UploaderSignature;
  /** 访问者的 identity (仅抽取后获得) */
  visitorIdentity?: string;
  /** 访问者的签名 (仅抽取后获得) */
  visitorSignature?: string;
}

/** 上传者签名 */
interface UploaderSignature {
  role: 'uploader';
  signature: string;
}

/** 抽取机会 */
interface DrawChance {
  /** 机会的 identity */
  identity: string;
  /** 服务器签名 */
  signature: string;
  /** 是否已被使用 */
  used: boolean;
}

/** 评论 */
interface Comment {
  /** 评论 ID */
  commentId: string;
  /** 评论者 identity (完整 identity 的前 8 字符) */
  identity: string;
  /** 昵称 */
  nickname: string;
  /** 评论内容 */
  content: string;
  /** 回复的目标 commentId (可空) */
  replyTo?: string;
}

/** API 响应分页结构 (如果后端支持) */
interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
}
```

### 6.2 Store 状态定义

```typescript
// src/stores/useCardStore.ts
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface CardStore {
  // ─── 版本号 ───
  /** schema 版本, 当前为 1 */
  version: number;

  // ─── 身份 ───
  /** 当前用户的 uploader identity (44 字符) */
  uploaderIdentity: string | null;

  // ─── 卡片集合 ───
  /** 我上传的卡片 (上传成功后追加) */
  cardsUploaded: Card[];
  /** 我抽取的卡片 (抽卡成功后追加) */
  cardsDrawn: Card[];

  // ─── 抽取机会 ───
  /** 当前的抽取机会列表 */
  drawChances: DrawChance[];

  // ─── 访问者身份 (用于查看私有卡) ───
  /** 访问者 identity (44 字符) */
  visitorIdentity: string | null;
  /** 访问者签名 */
  visitorSignature: string | null;

  // ─── Actions ───
  /** 设置 uploader identity */
  setUploaderIdentity: (identity: string) => void;

  /** 添加一张上传的卡片 */
  addCardUploaded: (card: Card) => void;

  /** 添加一张抽取的卡片 */
  addCardDrawn: (card: Card) => void;

  /** 批量设置抽取机会 */
  setDrawChances: (chances: DrawChance[]) => void;

  /** 移除一个抽取机会 (使用后) */
  removeDrawChance: (identity: string) => void;

  /** 设置访问者身份与签名 */
  setVisitorAuth: (identity: string, signature: string) => void;

  /** 清除所有数据 (用户手动触发) */
  clearStore: () => void;

  /** 用 cardsUploaded 和 cardsDrawn 收集所有已拥有的公钥 */
  getAllOwnedKeys: () => string[];
}
```

### 6.3 Store 实现

```typescript
// src/stores/useCardStore.ts (实现)

export const useCardStore = create<CardStore>()(
  persist(
    (set, get) => ({
      // ─── 初始状态 ───
      version: 1,
      uploaderIdentity: null,
      cardsUploaded: [],
      cardsDrawn: [],
      drawChances: [],
      visitorIdentity: null,
      visitorSignature: null,

      // ─── Actions ───
      setUploaderIdentity: (identity) =>
        set({ uploaderIdentity: identity }),

      addCardUploaded: (card) =>
        set((state) => ({
          cardsUploaded: [...state.cardsUploaded, card],
        })),

      addCardDrawn: (card) =>
        set((state) => ({
          cardsDrawn: [...state.cardsDrawn, card],
        })),

      setDrawChances: (chances) =>
        set({ drawChances: chances }),

      removeDrawChance: (identity) =>
        set((state) => ({
          drawChances: state.drawChances.filter(
            (c) => c.identity !== identity
          ),
        })),

      setVisitorAuth: (identity, signature) =>
        set({
          visitorIdentity: identity,
          visitorSignature: signature,
        }),

      clearStore: () =>
        set({
          uploaderIdentity: null,
          cardsUploaded: [],
          cardsDrawn: [],
          drawChances: [],
          visitorIdentity: null,
          visitorSignature: null,
          version: 1,
        }),

      getAllOwnedKeys: () => {
        const state = get();
        const uploadedKeys = state.cardsUploaded.map((c) => c.publicKey);
        const drawnKeys = state.cardsDrawn.map((c) => c.publicKey);
        return [...uploadedKeys, ...drawnKeys];
      },
    }),
    {
      name: 'knowledge-cards-storage', // localStorage key
      version: 1,                      // persist 中间件版本
    }
  )
);
```

### 6.4 persist 中间件行为

- 自动同步到 `localStorage['knowledge-cards-storage']`
- 页面刷新后状态恢复
- 版本号不匹配时自动丢弃旧数据
- 序列化 / 反序列化自动处理

---

## 7. 客户端签名方案

### 7.1 为什么不能用 Node.js crypto

浏览器环境没有 `crypto` 模块。Web Crypto API 不支持 secp256k1 曲线。所以必须使用纯 JS 实现。

### 7.2 @noble/curves 方案

```typescript
// src/services/crypto.ts
import { secp256k1 } from '@noble/curves/secp256k1';
import { bytesToHex, hexToBytes } from '@noble/curves/abstract/utils';

/**
 * 生成 secp256k1 密钥对
 * @returns { publicKey: string, privateKey: string } 均为 hex 编码
 */
export function generateKeyPair(): { publicKey: string; privateKey: string } {
  const privateKey = secp256k1.utils.randomPrivateKey();
  const publicKey = secp256k1.getPublicKey(privateKey);
  return {
    privateKey: bytesToHex(privateKey),
    publicKey: bytesToHex(publicKey),
  };
}

/**
 * 使用私钥对消息签名
 * @param message 待签名的消息 (UTF-8 字符串)
 * @param privateKey 私钥 (hex)
 * @returns 签名字符串 (hex)
 */
export function signMessage(message: string, privateKey: string): string {
  const msgBytes = new TextEncoder().encode(message);
  const sig = secp256k1.sign(msgBytes, privateKey);
  return bytesToHex(sig.toCompactRawBytes());
}

/**
 * 验证签名
 * @param message 原始消息
 * @param signature 签名 (hex)
 * @param publicKey 公钥 (hex)
 * @returns 是否有效
 */
export function verifySignature(
  message: string,
  signature: string,
  publicKey: string
): boolean {
  try {
    const msgBytes = new TextEncoder().encode(message);
    return secp256k1.verify(signature, msgBytes, publicKey);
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
 * @param identity 44 字符 identity
 * @param privateKey 私钥 (hex)
 * @returns { role: "uploader", signature: string }
 */
export function createUploaderSignature(
  identity: string,
  privateKey: string
): { role: 'uploader'; signature: string } {
  const message = `${identity}:role=uploader`;
  const signature = signMessage(message, privateKey);
  return { role: 'uploader', signature };
}

/**
 * 创建访问者签名
 * @param identity 44 字符 identity
 * @param cardPublicKey 卡片公钥
 * @param privateKey 私钥 (hex, 抽取卡片时获得)
 * @returns { role: "visitor", signature: string }
 */
export function createVisitorSignature(
  identity: string,
  cardPublicKey: string,
  privateKey: string
): { role: 'visitor'; signature: string } {
  const message = `${identity}:role=visitor:card=${cardPublicKey}`;
  const signature = signMessage(message, privateKey);
  return { role: 'visitor', signature };
}

/**
 * 从 privateKey 派生 publicKey
 */
export function getPublicKeyFromPrivate(privateKey: string): string {
  const pub = secp256k1.getPublicKey(hexToBytes(privateKey));
  return bytesToHex(pub);
}

/**
 * 生成 UUID v4
 */
export function generateUUID(): string {
  return crypto.randomUUID();
}

/**
 * Base64 编码/解码辅助
 */
export function base64Encode(data: string): string {
  return btoa(unescape(encodeURIComponent(data)));
}

export function base64Decode(data: string): string {
  return decodeURIComponent(escape(atob(data)));
}
```

### 7.3 关键签名流程

**上传者签名**:

1. 上传卡片后, 服务器返回 `{ privateKey, publicKey, identity }`
2. 客户端调用 `createUploaderSignature(identity, privateKey)`
3. 结果 `{ role: "uploader", signature }` 随请求发送, 服务器验证
4. 验证方式: 服务器用公钥验证签名 `identity:role=uploader`

**访问者签名**:

1. 抽取卡片后, 获得卡片的私钥
2. 客户端调用 `createVisitorSignature(visitorIdentity, cardPublicKey, cardPrivateKey)`
3. 结果 `{ role: "visitor", signature }` 用于后续查看私有卡片或发表评论

---

## 8. 导出文件格式

### 8.1 通用规则

- 文件编码: UTF-8
- 换行: LF (`\n`)
- 每个文件可包含多个条目
- 每个条目由 `-----BEGIN <TYPE>-----` 开始, `-----END <TYPE>-----` 结束
- 内容格式: YAML 风格键值对

### 8.2 卡片条目

```
-----BEGIN CARD-----
publicKey: abc123def456...
privateKey: 7890abc...
title: 我的知识卡片标题
content: |
  这是卡片的 Markdown 正文内容。
  支持多行文本。
  使用 | 多行标量语法。
author: 署名文字（可选）
isPublic: true
uploaderIdentity: xyz...
uploaderSignature:
  role: uploader
  signature: sig_value...
visitorIdentity: abc...（可选）
visitorSignature:
  role: visitor
  signature: sig_value...（可选）
-----END CARD-----
```

### 8.3 机会条目

```
-----BEGIN CHANCE-----
identity: chance_identity_44_chars...
signature: server_signature_value...
used: false
-----END CHANCE-----
```

### 8.4 最小导出（仅公钥 + 身份）

卡片可以仅导出核心认证信息, 不包含正文内容, 以减少文件大小:

```
-----BEGIN CARD-----
publicKey: abc123...
title: 标题（简述）
identity: uploader_identity...
signature:
  role: uploader
  signature: sig...
-----END CARD-----
```

### 8.5 文件命名规则

- 卡片导出: `card_{title}_{role}.txt`
- 机会导出: `roll_chance_{rand}.txt`
- 批量导出时自动合并为一个文件

---

## 9. 页面详细交互规格

### 9.1 HomePage

**路径**: `/`

**功能**: 首页, 导航入口, 展示最近公开卡片

**交互流程**:

1. 页面加载, 调用 API `GET /api/cards/public?limit=10` 获取最近公开卡片
2. 每张卡片以 `<CardPreview />` 组件展示, 点击跳转 `/cards/:publicKey`
3. 提供快速操作入口: 上传, 抽卡, 我的卡片, 库

**状态覆盖**:

| 状态 | 表现 |
| --- | --- |
| Loading | `<LoadingSpinner text="加载公开卡片..." />` |
| Empty (无公开卡片) | `<EmptyState title="还没有公开卡片" description="成为第一个上传者吧" actionText="上传卡片" onAction={() => navigate('/upload')} />` |
| Error | `<ErrorMessage message={错误信息} onRetry={重新加载} />` |
| Success | 展示卡片网格 + 快速入口区域 |
| 网络离线 | `navigator.onLine === false` 时显示离线提示横幅 |

**代码骨架**:

```typescript
// src/pages/HomePage.tsx (骨架)
function HomePage() {
  const [publicCards, setPublicCards] = useState<Card[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/cards/public?limit=10')
      .then((r) => r.json())
      .then(setPublicCards)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <LoadingSpinner text="加载公开卡片..." />;
  if (error) return <ErrorMessage message={error} onRetry={() => window.location.reload()} />;

  return (
    <div>
      <QuickActions />
      {publicCards.length === 0 ? (
        <EmptyState title="还没有公开卡片" description="..." actionText="上传卡片" onAction={() => navigate('/upload')} />
      ) : (
        <div className="card-grid">
          {publicCards.map((c) => <CardPreview key={c.publicKey} card={c} />)}
        </div>
      )}
    </div>
  );
}
```

---

### 9.2 UploadPage

**路径**: `/upload`

**功能**: 上传知识卡片, 获得抽取机会

**交互流程**:

1. 用户填写表单: 标题(必填, 最长100字符), Markdown 正文(必填, 最长50000字符), 署名(可选, 最长50字符)
2. 实时 Markdown 预览 (使用 `<MarkdownRenderer />`)
3. 点击"上传"按钮
4. 显示 `<LoadingSpinner />`, 按钮变为 `disabled` 状态
5. POST 请求 `POST /api/cards` 发送 `{ title, content, author }`
6. 服务器返回:
   ```json
   {
     "publicKey": "hex...",
     "privateKey": "hex...",
     "identity": "44-char-identity...",
     "isPublic": true,
     "chances": [
       { "identity": "...", "signature": "..." },
       { "identity": "...", "signature": "..." },
       { "identity": "...", "signature": "..." }
     ]
   }
   ```
7. 成功后:
   - 醒目展示 44 字符的 identity (大字号, 特殊背景色)
   - "复制 identity" 按钮 (使用 `navigator.clipboard.writeText()`)
   - "下载备份" 按钮 (触发文件下载)
   - 自动 claim 抽取机会: `POST /api/chances/claim` 传入 `{ identity, chances: [...] }`
   - claim 成功后调用 `setDrawChances()` 更新 store
   - 卡片数据存入 store: `addCardUploaded(card)`
   - 自动触发文件下载 `card_{title}_uploader.txt`
   - 显示"上传成功" toast
8. 表单保持可继续上传下一张

**表单验证**:

- 标题: 非空, 长度 1-100
- 正文: 非空, 长度 1-50000, 检查 Markdown 中是否包含 `<iframe>` / `<script>` / `<img onerror>` 等危险 HTML 标签 (虽然 react-markdown 不会执行, 但做好客户端过滤)
- 署名: 可选, 最长 50

**状态覆盖**:

| 状态 | 表现 |
| --- | --- |
| Loading (上传中) | `<LoadingSpinner text="正在上传卡片..." />`, 表单 disabled, 按钮显示"上传中..." |
| Error (网络错误) | `<ErrorMessage message="网络错误, 请重试" onRetry={重新提交} />` |
| Error (服务器拒绝) | `<ErrorMessage message={服务器返回的错误信息} />` |
| Error (表单验证失败) | 字段下方红色提示文字 |
| Success (上传完成) | identity 醒目展示, 复制+下载按钮, toast "上传成功", 机会自动 claim |
| Success (claim 失败) | 提示"卡片上传成功, 但抽取机会领取失败, 可稍后手动重试", 提供重试按钮 |

**identity 醒目展示设计**:

```
┌────────────────────────────────────┐
│  ✅ 卡片上传成功!                    │
│                                      │
│  你的卡片身份标识 (请妥善保管):       │
│  ┌──────────────────────────────────┐│
│  │ fG7dH2kL9pQw3xYz8vBnM5cR1tU     ││
│  └──────────────────────────────────┘│
│                                      │
│  [📋 复制 identity]  [⬇️ 下载备份]    │
│                                      │
│  抽取机会已自动领取: 3 次             │
└────────────────────────────────────┘
```

---

### 9.3 CardViewPage

**路径**: `/cards/:publicKey`

**功能**: 查看单张卡片详情, 包含 Markdown 渲染和评论区

**交互流程**:

1. 从 URL 参数获取 `publicKey`
2. 请求 `GET /api/cards/:publicKey` 获取卡片 meta 信息
3. 服务器返回 `{ isPublic, title, content, author, uploaderIdentity }` (如果公开) 或仅 `{ isPublic: false }` (如果私有)
4. **公开卡片**: 直接渲染 Markdown, 评论区需认证
5. **私有卡片**: 显示认证控制界面 `<AuthGate />`

**AuthGate 认证控制**:

组件提供两个角色入口:

**上传者身份验证**:
- 从 `useCardStore` 的 `cardsUploaded` 中查找匹配 `publicKey` 的卡片
- 如果找到, 自动提取 `privateKey` 和 `uploaderIdentity`
- 调用 `createUploaderSignature(uploaderIdentity, privateKey)`
- 发送 `POST /api/cards/:publicKey/auth` 携带 `{ identity, role: "uploader", signature }`
- 服务器验证通过后返回完整卡片数据

**访问者身份验证**:
- 从 `useCardStore` 获取 `visitorIdentity` 和 `visitorSignature`
- 发送 `POST /api/cards/:publicKey/auth` 携带 `{ identity: visitorIdentity, role: "visitor", signature: visitorSignature }`
- 服务器验证通过后返回完整卡片数据

**如果两种认证都不满足**:
- 显示 `<EmptyState title="无法访问此卡片" description="需要上传者或访问者身份才能查看" />`

**CommentSection 评论区**:

```typescript
// src/components/CommentSection.tsx (设计)

interface CommentSectionProps {
  cardPublicKey: string;
  /** 是否已通过认证 */
  isAuthenticated: boolean;
  /** 认证后的 identity (用于评论) */
  identity: string;
}
```

**评论流程**:

1. 检查是否已通过卡片认证
2. 如果未认证, 显示提示"请先认证后再评论"
3. 评论表单:
   - `nickname` (必填, 最长 30 字符)
   - `content` (必填, 最长 1000 字符)
   - 可选 `replyCommentId` (回复某条评论时自动填入)
4. 提交 `POST /api/cards/:publicKey/comments`
   - 请求体: `{ identity: identity前8字符, nickname, content, replyTo }`
5. 服务器黑名单检查: 如果 `identity` 在黑名单中, 返回 403
6. 成功后刷新评论列表

**Comment identity**:

`commentIdentity = identity.substring(0, 8)` -- 自动截取完整 identity 的前 8 字符作为评论者标识。这样可以保护隐私, 同时允许一定程度的身份追溯。

**状态覆盖**:

| 状态 | 表现 |
| --- | --- |
| Loading (卡片信息) | `<LoadingSpinner text="加载卡片信息..." />` |
| Error (卡片不存在) | `<ErrorMessage message="卡片不存在或已被删除" />` |
| Error (网络错误) | `<ErrorMessage message={错误信息} onRetry={重试} />` |
| 公开卡片未认证 | 显示 Markdown 内容 + "认证后可以评论" |
| 私有卡片未认证 | 显示 AuthGate (上传者/访问者选择) |
| 私有卡片认证失败 | `<ErrorMessage message="身份验证失败, 请检查你的密钥" />` |
| 评论加载中 | `<LoadingSpinner size="sm" />` |
| 评论为空 | `<EmptyState title="暂无评论" description="来写第一条评论吧" />` |
| 评论提交中 | 按钮"提交中..." disabled |
| 评论提交成功 | 评论列表追加, 表单清空 |
| 评论被黑名单拒绝 | `<ErrorMessage message="你的身份已被列入黑名单, 无法评论" />` |

---

### 9.4 DrawPage

**路径**: `/draw`

**功能**: 使用抽取机会随机获得一张卡片

**交互流程**:

1. 页面加载, 检查 `drawChances` 中 `used === false` 的数量
2. 显示剩余机会数
3. 点击"抽取一张"按钮
4. **请求参数准备**:
   ```typescript
   const identity = uploaderIdentity;       // 或者当前有效的 identity
   const chanceIdentity = selectedChance.identity;
   const chanceSignature = selectedChance.signature;
   const drawnKeys = getAllOwnedKeys();     // 从 store 收集所有已拥有的公钥
   ```
5. 按钮变为 `<LoadingSpinner />`, 显示"正在抽取..."
6. 请求 `POST /api/cards/draw`
   ```json
   {
     "identity": "44-char...",
     "chanceIdentity": "chance-identity...",
     "chanceSignature": "signature...",
     "drawnKeys": ["pk1", "pk2", "..."]
   }
   ```
7. 服务器逻辑:
   - 验证 `chanceIdentity` + `chanceSignature` 有效且未使用
   - 从数据库中筛选: 所有公开卡片 + 未在 `drawnKeys` 列表中的卡片
   - 随机选一张
   - 生成新的 `visitorIdentity` 和 `visitorSignature`
   - 删除此抽取机会
   - 返回卡片数据 + visitor 信息
8. 成功响应:
   ```json
   {
     "card": { "publicKey", "privateKey", "title", "content", "author", "uploaderIdentity" },
     "visitorIdentity": "...",
     "visitorSignature": "..."
   }
   ```
9. 客户端:
   - `addCardDrawn(card)` 存入 store
   - `removeDrawChance(chanceIdentity)` 移除已使用的机会
   - 设置 `setVisitorAuth(visitorIdentity, visitorSignature)`
   - 展示抽卡结果

**抽取结果展示**:

```
┌────────────────────────────────────┐
│  🎉 抽卡成功!                       │
│                                      │
│  ┌──────────────────────────────────┐│
│  │  标题: 某某知识                  ││
│  │  作者: 匿名                     ││
│  │                                  ││
│  │  正文预览 (前 200 字)...         ││
│  └──────────────────────────────────┘│
│                                      │
│  [📖 查看完整]  [📋 入库]            │
└────────────────────────────────────┘
```

**状态覆盖**:

| 状态 | 表现 |
| --- | --- |
| Loading (初始) | `<LoadingSpinner text="加载机会信息..." />` |
| Empty (无机会) | `<EmptyState title="没有抽取机会" description="去上传卡片获取机会" actionText="上传卡片" onAction={() => navigate('/upload')} />` |
| Loading (抽卡中) | 按钮 `<LoadingSpinner size="sm" text="抽取中..." />`, 按钮 disabled |
| Empty (卡片池为空) | `<EmptyState title="卡片池已空" description="目前没有可抽取的卡片, 请稍后再来" />` |
| Error (机会无效) | `<ErrorMessage message="该抽取机会已失效或无效" onRetry={选择其他机会} />` |
| Error (网络错误) | `<ErrorMessage message={错误信息} onRetry={重试} />` |
| Success | 展示结果卡片, 操作按钮 |
| 连续抽卡 (机会不足) | 自动跳转到 ChancesPage 或提示"机会不足" |

---

### 9.5 MyCardsPage

**路径**: `/my-cards`

**功能**: 列出我上传的所有卡片

**交互流程**:

1. 从 `useCardStore` 读取 `cardsUploaded` 数组
2. 每张卡片以 `<CardPreview />` 渲染
3. 点击卡片跳转到 `/cards/:publicKey`
4. 提供"上传新卡片"按钮跳转到 `/upload`

**状态覆盖**:

| 状态 | 表现 |
| --- | --- |
| Loading (如果需要从服务器同步) | `<LoadingSpinner text="同步上传的卡片..." />` |
| Empty (无上传) | `<EmptyState title="还没有上传过卡片" description="上传你的第一张知识卡片" actionText="上传卡片" onAction={() => navigate('/upload')} />` |
| Error | `<ErrorMessage message={错误信息} />` |
| Success | 卡片列表 |
| 部分卡片数据不完整 | 在不完整的卡片上显示"数据不完整"标记 |

---

### 9.6 LibraryPage

**路径**: `/library`

**功能**: 列出我抽取的所有卡片

**交互流程**:

1. 从 `useCardStore` 读取 `cardsDrawn` 数组
2. 每张卡片以 `<CardPreview />` 渲染
3. 点击卡片跳转到 `/cards/:publicKey`
4. 支持按标题搜索 (客户端过滤)
5. 提供"去抽卡"按钮跳转到 `/draw`

**状态覆盖**:

| 状态 | 表现 |
| --- | --- |
| Empty (无抽取) | `<EmptyState title="卡片库为空" description="去抽取一些卡片" actionText="去抽卡" onAction={() => navigate('/draw')} />` |
| Success | 卡片列表, 搜索框 |
| 搜索无结果 | `<EmptyState title="没有匹配的卡片" description="试试其他关键词" />` |
| Error | `<ErrorMessage message={错误信息} />` |

---

### 9.7 ChancesPage

**路径**: `/chances`

**功能**: 查看和管理抽取机会

**交互流程**:

1. 从 `useCardStore` 读取 `drawChances` 数组
2. 过滤 `used === false` 的机会
3. 显示总数和列表
4. 每个机会显示: identity 的前 16 字符 + 状态
5. 点击"使用"跳转到 `/draw` 并自动选中该机会
6. 提供"刷新"按钮: 调用 `POST /api/chances/claim` 尝试从服务器同步最新机会

**状态覆盖**:

| 状态 | 表现 |
| --- | --- |
| Empty (无机会) | `<EmptyState title="没有抽取机会" description="上传卡片获得抽取机会" actionText="上传卡片" onAction={() => navigate('/upload')} />` |
| Success | 机会列表, 总数显示 |
| Loading (刷新中) | `<LoadingSpinner size="sm" text="同步中..." />` |
| Error (刷新失败) | `<ErrorMessage message="同步失败" onRetry={重试} />` |

---

### 9.8 ImportPage

**路径**: `/import`

**功能**: 从 .txt 文件导入卡片和机会数据

**交互流程**:

1. 文件选择: `<input type="file" accept=".txt" />`
2. 选择文件后自动解析:
   - 读取文件内容 (UTF-8)
   - 按 `-----BEGIN <TYPE>-----` ... `-----END <TYPE>-----` 分割条目
   - 每个条目解析为 YAML 风格键值对
   - `content` 字段处理 `|` 多行标量语法
3. 解析结果以 `<ImportPreview />` 展示:
   - 每个条目一行: 类型 (卡片/机会), 标题 (卡片), 状态
   - 勾选想要导入的条目 (默认全选)
   - 检查是否有重复的公钥 (本地已存在的标记为"已存在")
4. 点击"确认导入":
   - 遍历选中的条目
   - 卡片条目: `addCardUploaded(card)` 或 `addCardDrawn(card)` (根据条目中的 role 或解析上下文判断)
   - 机会条目: `setDrawChances([...existing, ...newChances])`
   - 显示导入结果 (成功 N 条, 跳过 M 条)

**解析器实现要点**:

```typescript
// src/utils/parser.ts

interface ParsedEntry {
  type: 'CARD' | 'CHANCE';
  data: Record<string, unknown>;
}

/** 解析完整的导入文件内容 */
export function parseImportContent(content: string): ParsedEntry[] {
  const entries: ParsedEntry[] = [];
  const blockRegex = /-----BEGIN\s+(CARD|CHANCE)-----\n([\s\S]*?)-----END\s+\1-----/g;
  let match;

  while ((match = blockRegex.exec(content)) !== null) {
    const type = match[1] as 'CARD' | 'CHANCE';
    const body = match[2].trim();
    const data = parseYamlBlock(body);
    entries.push({ type, data });
  }

  return entries;
}

/** 解析 YAML 风格块 (简易实现, 非完整 YAML 解析器) */
function parseYamlBlock(body: string): Record<string, unknown> {
  const lines = body.split('\n');
  const result: Record<string, unknown> = {};
  let currentKey: string | null = null;
  let multilineValue: string[] = [];

  for (const line of lines) {
    // 检测多行标量结束
    if (currentKey && !line.startsWith('  ')) {
      result[currentKey] = multilineValue.join('\n').trimEnd();
      currentKey = null;
      multilineValue = [];
    }

    // 处理多行标量
    if (currentKey) {
      multilineValue.push(line.replace(/^  /, ''));
      continue;
    }

    // 处理多行标量开始: key: |
    const multiMatch = line.match(/^(\w+):\s+\|$/);
    if (multiMatch) {
      currentKey = multiMatch[1];
      multilineValue = [];
      continue;
    }

    // 处理简单 key: value
    const simpleMatch = line.match(/^(\w+):\s+(.*)$/);
    if (simpleMatch) {
      const key = simpleMatch[1];
      const value = simpleMatch[2].trim();
      // 尝试解析嵌套对象 (缩进)
      if (value.startsWith('{') || value.startsWith('[')) {
        try { result[key] = JSON.parse(value); } catch { result[key] = value; }
      } else {
        result[key] = value;
      }
      continue;
    }
  }

  // 处理最后的 multline
  if (currentKey) {
    result[currentKey] = multilineValue.join('\n').trimEnd();
  }

  return result;
}
```

**状态覆盖**:

| 状态 | 表现 |
| --- | --- |
| Empty (未选文件) | "选择一个 .txt 文件导入" 提示 |
| Loading (解析中) | `<LoadingSpinner size="sm" text="解析文件中..." />` |
| Error (格式错误) | `<ErrorMessage message="文件格式无法识别, 请检查文件内容" />` |
| Error (文件编码问题) | `<ErrorMessage message="文件编码不支持, 请使用 UTF-8 编码" />` |
| Preview (解析成功) | `<ImportPreview />` 展示条目列表, 勾选框 |
| Success (导入完成) | 显示结果: "成功导入 N 张卡片, M 个机会, S 条已跳过" |
| 部分重复 | 重复条目标记"已存在", 默认不勾选 |

---

### 9.9 ExportPage

**路径**: `/export`

**功能**: 选择并导出现有数据

**交互流程**:

1. 从 `useCardStore` 读取 `cardsUploaded`, `cardsDrawn`, `drawChances`
2. 分 Tab/分区展示: "卡片" Tab 和 "机会" Tab
3. 每个条目带勾选框
4. 提供全选/取消全选
5. 点击"导出选中":
   - 按导出格式拼接
   - 自动触发文件下载 `<a download="export_{timestamp}.txt">`

**导出内容筛选**:

用户可以选择导出:
- 仅卡片 (上传的 + 抽取的)
- 仅机会
- 全部
- 自定义勾选

**导出代码骨架**:

```typescript
// src/pages/ExportPage.tsx (核心逻辑)

function generateExportContent(
  cards: Card[],
  chances: DrawChance[]
): string {
  const parts: string[] = [];

  for (const card of cards) {
    parts.push(formatCardEntry(card));
  }

  for (const chance of chances) {
    parts.push(formatChanceEntry(chance));
  }

  return parts.join('\n\n');
}

function formatCardEntry(card: Card): string {
  return [
    '-----BEGIN CARD-----',
    `publicKey: ${card.publicKey}`,
    `privateKey: ${card.privateKey}`,
    `title: ${card.title}`,
    'content: |',
    ...card.content.split('\n').map((l) => `  ${l}`),
    `author: ${card.author || ''}`,
    `isPublic: ${card.isPublic}`,
    `uploaderIdentity: ${card.uploaderIdentity}`,
    '-----END CARD-----',
  ].join('\n');
}

function formatChanceEntry(chance: DrawChance): string {
  return [
    '-----BEGIN CHANCE-----',
    `identity: ${chance.identity}`,
    `signature: ${chance.signature}`,
    `used: ${chance.used}`,
    '-----END CHANCE-----',
  ].join('\n');
}
```

**状态覆盖**:

| 状态 | 表现 |
| --- | --- |
| Empty (无卡片也无机会) | `<EmptyState title="没有可导出的内容" description="先上传或抽取一些卡片" />` |
| Success (有数据) | 列表 + 勾选框 |
| 导出中 | 按钮"生成文件中..." disabled |
| 导出完成 | 浏览器自动下载 |
| 未选中任何条目 | "请至少选择一项" 提示, 导出按钮 disabled |

---

## 10. 通用行为与边界状态

### 10.1 每个页面的四态覆盖

以下矩阵适用于每个页面组件:

| 状态 | 触发条件 | 渲染组件 | 用户操作 |
| --- | --- | --- | --- |
| **Loading** | 初始加载 / 提交请求后 | `<LoadingSpinner />` | 耐心等待, 界面不可交互 |
| **Empty** | 数据为空 (列表/结果无内容) | `<EmptyState />` | 引导按钮 (上传/抽卡/导入) |
| **Error** | 网络错误 / 服务器错误 / 验证失败 | `<ErrorMessage />` | 重试 / 返回 / 修改输入 |
| **Success** | 数据正常 / 操作成功 | 正常内容渲染 | 可正常交互 |

### 10.2 边界情况处理

| 场景 | 处理方式 |
| --- | --- |
| localStorage 满 | 捕获 `QuotaExceededError`, 提示用户清理旧数据 |
| 浏览器不支持 Clipboard API | 降级为手动选中 + 提示 Ctrl+C |
| 文件选择后取消 | 不做任何操作, 保持当前状态 |
| 重复导入相同 identity | 检查 `cardsUploaded` 和 `cardsDrawn` 中的 `publicKey`, 标记重复 |
| 导入数据版本不匹配 | 检查 `kc_version`, 未来扩展时做迁移 |
| 路由参数非法 | `/cards/:publicKey` 中 publicKey 格式无效时显示错误 |
| 多次快速点击"抽卡" | 按钮在请求期间 disabled, 防止重复请求 |
| 浏览器刷新导致 store 丢失 | persist 中间件自动恢复 |
| 空文件导入 | 提示"文件内容为空" |
| 超大文件导入 | 限制文件大小 (建议 5MB), 超出时提示 |

---

## 11. localStorage 结构

### 11.1 自动管理 (通过 Zustand persist)

```
Key: knowledge-cards-storage
Value: (自动序列化的 JSON)
```

### 11.2 手动管理的键

| key | 类型 | 说明 |
| --- | --- | --- |
| `kc_version` | `number` | schema 版本号, 当前为 `1`. 用于未来数据迁移 |
| `knowledge-cards-storage` | `string` (JSON) | Zustand persist 自动管理的完整 store 数据 |

### 11.3 version 字段作用

```typescript
// 当未来需要数据迁移时:
// 1. 读取 kc_version
// 2. 如果 < 新版本, 执行迁移脚本
// 3. 更新 kc_version

const CURRENT_VERSION = 1;

function migrateIfNeeded(): void {
  const storedVersion = localStorage.getItem('kc_version');
  const version = storedVersion ? parseInt(storedVersion, 10) : 0;

  if (version < CURRENT_VERSION) {
    // 执行迁移逻辑
    // ...
    localStorage.setItem('kc_version', String(CURRENT_VERSION));
  }
}
```

---

## 12. API 接口约定

### 12.1 接口列表

| 方法 | 路径 | 请求体 | 响应 | 说明 |
| --- | --- | --- | --- | --- |
| GET | `/api/cards/public` | `?limit=&offset=` | `{ cards: Card[] }` | 获取公开卡片列表 |
| POST | `/api/cards` | `{ title, content, author? }` | `{ publicKey, privateKey, identity, isPublic, chances: DrawChance[] }` | 上传卡片 |
| GET | `/api/cards/:publicKey` | - | `{ isPublic, title?, content?, author?, uploaderIdentity? }` | 获取卡片 meta |
| POST | `/api/cards/:publicKey/auth` | `{ identity, role, signature }` | `{ title, content, author, uploaderIdentity }` | 认证访问私有卡 |
| POST | `/api/cards/draw` | `{ identity, chanceIdentity, chanceSignature, drawnKeys[] }` | `{ card, visitorIdentity, visitorSignature }` | 抽取卡片 |
| POST | `/api/chances/claim` | `{ identity }` | `{ chances: DrawChance[] }` | 领取未使用的机会 |
| GET | `/api/cards/:publicKey/comments` | - | `{ comments: Comment[] }` | 获取评论列表 |
| POST | `/api/cards/:publicKey/comments` | `{ identity, nickname, content, replyTo? }` | `{ comment: Comment }` | 发表评论 |

### 12.2 通用错误响应格式

```json
{
  "error": {
    "code": "CARD_NOT_FOUND",
    "message": "卡片不存在"
  }
}
```

常见错误码:

| 错误码 | HTTP 状态码 | 说明 |
| --- | --- | --- |
| `INVALID_SIGNATURE` | 401 | 签名验证失败 |
| `CHANCE_EXPIRED` | 410 | 抽取机会已使用或过期 |
| `CARD_NOT_FOUND` | 404 | 卡片不存在 |
| `BLACKLISTED` | 403 | 已被列入黑名单 |
| `VALIDATION_ERROR` | 400 | 请求参数验证失败 |
| `DRAW_POOL_EMPTY` | 404 | 无可抽取的卡片 |

---

## 13. 样式与设计注意事项

### 13.1 设计原则

- 简洁, 清晰, 内容优先
- 移动端适配 (响应式)
- 禁用 HTML 标签渲染, 纯 Markdown
- 所有列表支持空状态展示
- 操作反馈及时 (loading / error / success)

### 13.2 Markdown 安全

```typescript
// src/components/MarkdownRenderer.tsx
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

interface MarkdownRendererProps {
  content: string;
}

export function MarkdownRenderer({ content }: MarkdownRendererProps) {
  return (
    <div className="markdown-body">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        // 注意: 不传递 rehypePlugins, 特别是不要用 rehype-raw
        // 这确保所有 HTML 标签被转义而非渲染
        disallowedElements={['script', 'iframe', 'object', 'embed']}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
```

### 13.3 样式方案建议

推荐使用 CSS Modules 或 Tailwind CSS:

- **CSS Modules**: Vite 原生支持, 零配置
- **Tailwind CSS**: 如果团队熟悉, 开发效率高

建议的 CSS 变量:

```css
:root {
  --color-primary: #2563eb;
  --color-primary-hover: #1d4ed8;
  --color-success: #16a34a;
  --color-error: #dc2626;
  --color-warning: #f59e0b;
  --color-bg: #ffffff;
  --color-bg-secondary: #f8fafc;
  --color-text: #1e293b;
  --color-text-secondary: #64748b;
  --color-border: #e2e8f0;
  --radius: 8px;
  --shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
}
```

### 13.4 响应式断点

```css
/* sm: mobile first / 自适应 */
/* md: ≥768px */
/* lg: ≥1024px */
```

### 13.5 Markdown 正文样式

`markdown-body` 类应提供:

- 清晰的排版层级 (h1-h6)
- 代码块带背景色
- 表格带边框
- 图片最大宽度限制
- 链接颜色
- 引用块样式
- 列表样式

---

## 14. 错误处理与安全

### 14.1 全局错误边界

```typescript
// 包裹在路由出口外层, 捕获 React 渲染错误
class ErrorBoundary extends React.Component {
  state = { hasError: false, error: null };

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }

  render() {
    if (this.state.hasError) {
      return <ErrorMessage message="页面渲染异常, 请刷新重试" />;
    }
    return this.props.children;
  }
}
```

### 14.2 安全注意事项

| 风险 | 防护措施 |
| --- | --- |
| XSS (Markdown 内嵌 HTML) | react-markdown 默认不渲染 HTML, 禁止 rehype-raw |
| 私钥泄露 | 私钥仅存 localStorage, 导出时包含在文件中, 提醒用户妥善保管 |
| 签名伪造 | 使用 secp256k1 验证, 服务器端双重验证 |
| localStorage 污染 | persist 的 version 字段, 不匹配时重置 |
| CSRF | API 使用 `Content-Type: application/json`, 不依赖 cookie |
| 大文件上传 | 前端限制 5MB, 后端再做限制 |
| 重复提交 | 按钮 disabled + 请求锁 |

### 14.3 API 请求封装

```typescript
// src/services/api.ts

const BASE_URL = '/api';

class ApiError extends Error {
  constructor(
    public code: string,
    message: string,
    public status: number
  ) {
    super(message);
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const url = `${BASE_URL}${path}`;
  const res = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
    ...options,
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new ApiError(
      body.error?.code || 'UNKNOWN',
      body.error?.message || `HTTP ${res.status}`,
      res.status
    );
  }

  return res.json();
}

export const api = {
  getPublicCards: (limit = 10, offset = 0) =>
    request<{ cards: Card[] }>(`/cards/public?limit=${limit}&offset=${offset}`),

  uploadCard: (data: { title: string; content: string; author?: string }) =>
    request<{
      publicKey: string;
      privateKey: string;
      identity: string;
      isPublic: boolean;
      chances: DrawChance[];
    }>('/cards', { method: 'POST', body: JSON.stringify(data) }),

  getCardMeta: (publicKey: string) =>
    request<{ isPublic: boolean; title?: string; content?: string; author?: string; uploaderIdentity?: string }>(
      `/cards/${publicKey}`
    ),

  authCard: (publicKey: string, data: { identity: string; role: string; signature: string }) =>
    request<{ title: string; content: string; author: string; uploaderIdentity: string }>(
      `/cards/${publicKey}/auth`,
      { method: 'POST', body: JSON.stringify(data) }
    ),

  drawCard: (data: { identity: string; chanceIdentity: string; chanceSignature: string; drawnKeys: string[] }) =>
    request<{ card: Card; visitorIdentity: string; visitorSignature: string }>(
      '/cards/draw',
      { method: 'POST', body: JSON.stringify(data) }
    ),

  claimChances: (identity: string) =>
    request<{ chances: DrawChance[] }>('/chances/claim', {
      method: 'POST',
      body: JSON.stringify({ identity }),
    }),

  getComments: (publicKey: string) =>
    request<{ comments: Comment[] }>(`/cards/${publicKey}/comments`),

  postComment: (publicKey: string, data: { identity: string; nickname: string; content: string; replyTo?: string }) =>
    request<{ comment: Comment }>(`/cards/${publicKey}/comments`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
};
```

---

## 附录: 开发检查清单

### 实现顺序建议

1. 项目脚手架: Vite + React + TypeScript + 路由
2. Zustand store + persist 配置
3. 共享组件: LoadingSpinner, ErrorMessage, EmptyState
4. Header + MainLayout
5. 密码学工具: `crypto.ts` (signature, key generation)
6. API 封装: `api.ts`
7. HomePage (静态)
8. UploadPage (核心功能)
9. DrawPage (核心功能)
10. CardViewPage + AuthGate + CommentSection
11. MyCardsPage + LibraryPage
12. ChancesPage
13. ImportPage + parser
14. ExportPage + formatter
15. MarkdownRenderer
16. 样式打磨 + 响应式
17. 边界情况测试

### 验证清单

- [ ] 所有 9 个路由可访问
- [ ] 上传卡片后 identity 正确展示, 文件下载正常
- [ ] 抽取机会自动 claim 并持久化
- [ ] 抽卡时不会抽到自己已拥有的卡片
- [ ] 公开卡片无需认证即可查看
- [ ] 私有卡片认证后正常显示
- [ ] 评论发表后显示在列表中
- [ ] 评论身份被截断为 8 字符
- [ ] 导出文件格式符合规范
- [ ] 导入可正确解析并恢复数据
- [ ] localStorage 刷新后数据不丢失
- [ ] 所有空状态、加载态、错误态有展示
- [ ] react-markdown 不渲染 HTML 标签
- [ ] @noble/curves 签名在浏览器中正常工作
