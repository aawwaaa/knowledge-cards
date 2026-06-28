/** 卡片数据结构 */
export interface Card {
  /** 卡片的公钥 (44 字符 base64url) */
  publicKey: string;
  /** 卡片的私钥 (PEM), 仅上传者持有; 抽取的卡片无此字段 */
  privateKey?: string;
  /** 卡片标题 */
  title: string;
  /** Markdown 正文 */
  content: string;
  /** 署名 */
  byline?: string;
  /** 此卡片在服务器端是否为公开 */
  isPublic: boolean;
  /** 上传者的 identity (44 字符) */
  uploaderIdentity?: string;
  /** 上传者的签名 { role: "uploader", signature } */
  uploaderSignature?: UploaderSignature;
  /** 访问者的 identity (仅抽取后获得) */
  visitorIdentity?: string;
  /** 访问者的签名 (仅抽取后获得) */
  visitorSignature?: VisitorSignature;
}

/** 上传者签名 */
export interface UploaderSignature {
  role: 'uploader';
  signature: string;
}

/** 访问者签名 */
export interface VisitorSignature {
  role: 'visitor';
  signature: string;
}

/** 抽取机会（前端存储用） */
export interface DrawChance {
  identity: string;
  signature: string;
  used: boolean;
}

/** 后端返回的原始机会条目（带 serverSignature） */
export interface RawChance {
  identity: string;
  serverSignature: string;
}

/** 评论 */
export interface Comment {
  commentId: string;
  /** 后端返回 commentIdentity, 前端映射为 identity */
  identity: string;
  nickname: string;
  content: string;
  /** 后端返回 replyCommentId, 前端映射为 replyTo */
  replyTo?: string;
  createdAt?: string;
}

/** API 通用错误响应（后端实际格式: error 是字符串） */
export interface ApiErrorBody {
  error: string;
  message: string;
}

// ─── 通用卡片响应类型 ───

/** 后端统一的卡片响应字段 */
export interface CardResponse {
  publicKey: string;
  title: string;
  content: string;
  byline: string;
  isPublic: boolean;
  uploaderIdentity: string;
  createdAt: string;
}

/** 抽卡返回的卡片（带 privateKey） */
export interface DrawCardResponse extends CardResponse {
  privateKey: string;
}

// ─── 上传卡片 ───

/** POST /api/v1/cards 请求 */
export interface UploadCardRequest {
  title: string;
  content: string;
  byline?: string;
}

/** POST /api/v1/cards 响应（后端实际） */
export interface UploadCardResponse {
  card: CardResponse;
  privateKey: string;
  chances: RawChance[];
}

// ─── 查看卡片 ───

/** GET /api/v1/cards/:publicKey 响应
 *  后端直接返回扁平 CardResponse（公开卡或认证通过的私有卡）
 *  私有卡无认证 → 401 MISSING_AUTH
 *  卡片不存在 → 404 CARD_NOT_FOUND
 */
export type CardFetchResponse = CardResponse;

// ─── 公开卡片列表 ───

export interface PublicCardListResponse {
  cards: CardResponse[];
}

// ─── 抽取卡片 ───

/** POST /api/v1/draw 请求 */
export interface DrawRequest {
  identity: string;
  chanceIdentity: string;
  chanceSignature: string;
  drawnKeys: string[];
}

/** POST /api/v1/draw 响应（后端实际） */
export interface DrawResponse {
  card: DrawCardResponse;
  visitorIdentity: string;
  visitorSignature: string;
}

// ─── 领取机会 ───

/** POST /api/v1/chances/claim 请求 */
export interface ClaimRequest {
  identity: string;
}

/** POST /api/v1/chances/claim 响应（后端实际） */
export interface ClaimResponse {
  chances: RawChance[];
}

/** 前端抽卡结果（用于跨路由持久化） */
export interface DrawResult {
  publicKey: string;
  title: string;
  content: string;
  byline?: string;
  uploaderIdentity: string;
  isPublic: boolean;
}

// ─── 评论 ───

/** GET /api/v1/cards/:publicKey/comments 响应 */
export interface CommentsResponse {
  comments: BackendComment[];
  nextCursor?: string;
  hasMore: boolean;
}

/** 后端原始评论字段 */
export interface BackendComment {
  commentId: string;
  cardPublicKey: string;
  commentIdentity: string;
  nickname: string;
  content: string;
  replyCommentId: string | null;
  createdAt: string;
}

/** POST /api/v1/cards/:publicKey/comments 请求 */
export interface PostCommentRequest {
  nickname: string;
  content: string;
  replyCommentId?: string;
}

/** POST /api/v1/cards/:publicKey/comments 响应（后端返回扁平对象） */
export type PostCommentResponse = BackendComment;

// ─── 认证头 ───

/** 认证头参数 */
export interface AuthHeaders {
  identity: string;
  role: 'uploader' | 'visitor';
  signature: string;
}

/** 导入解析条目 */
export interface ParsedEntry {
  type: 'CARD' | 'CHANCE';
  data: Record<string, unknown>;
}

/** 导出选项 */
export type ExportTab = 'cards' | 'chances' | 'all';

/** API 通用错误码 */
export const ErrorCodes = {
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  INVALID_KEY: 'INVALID_KEY',
  MISSING_AUTH: 'MISSING_AUTH',
  FORBIDDEN: 'FORBIDDEN',
  INVALID_CHANCE: 'INVALID_CHANCE',
  BLACKLISTED: 'BLACKLISTED',
  CARD_NOT_FOUND: 'CARD_NOT_FOUND',
  NO_CHANCES: 'NO_CHANCES',
  NO_CARDS_AVAILABLE: 'NO_CARDS_AVAILABLE',
  RATE_LIMITED: 'RATE_LIMITED',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const;
