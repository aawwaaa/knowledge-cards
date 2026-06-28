export const APP_NAME = '知识卡片交换系统';

export const API_BASE = '/api/v1';

export const STORAGE_KEY = 'knowledge-cards-storage';

export const SCHEMA_VERSION = 1;

/** localStorage key for manual version tracking */
export const VERSION_KEY = 'kc_version';

export const LIMITS = {
  TITLE_MAX_LENGTH: 100,
  CONTENT_MAX_LENGTH: 50_000,
  AUTHOR_MAX_LENGTH: 50,
  NICKNAME_MAX_LENGTH: 30,
  COMMENT_MAX_LENGTH: 1_000,
  FILE_SIZE_MAX: 5 * 1024 * 1024, // 5MB
  PUBLIC_CARDS_LIMIT: 10,
} as const;

export const ROUTES = {
  HOME: '/',
  UPLOAD: '/upload',
  CARD_VIEW: '/cards/:publicKey',
  DRAW: '/draw',
  MY_CARDS: '/my-cards',
  LIBRARY: '/library',
  CHANCES: '/chances',
  IMPORT: '/import',
  EXPORT: '/export',
} as const;

export const ERROR_MESSAGES: Record<string, string> = {
  INVALID_SIGNATURE: '签名验证失败',
  CHANCE_EXPIRED: '该抽取机会已失效',
  CARD_NOT_FOUND: '卡片不存在',
  BLACKLISTED: '你的身份已被列入黑名单',
  VALIDATION_ERROR: '请求参数验证失败',
  DRAW_POOL_EMPTY: '目前没有可抽取的卡片',
  NETWORK_ERROR: '网络错误, 请检查网络连接',
  UNKNOWN: '未知错误',
};

export const IDENTITY_LENGTH = 44;
export const COMMENT_IDENTITY_LENGTH = 8;

export const UI = {
  TOAST_DURATION: 3000,
  TEXTAREA_ROWS: 12,
  PREVIEW_CHARS: 200,
} as const;
