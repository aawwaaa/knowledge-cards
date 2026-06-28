import { API_BASE } from '../utils/constants';
import type {
  UploadCardRequest,
  UploadCardResponse,
  CardFetchResponse,
  PublicCardListResponse,
  DrawRequest,
  DrawResponse,
  ClaimRequest,
  ClaimResponse,
  CommentsResponse,
  PostCommentRequest,
  PostCommentResponse,
  AuthHeaders,
} from '../types';

class ApiError extends Error {
  code: string;
  status: number;

  constructor(code: string, message: string, status: number) {
    super(message);
    this.code = code;
    this.status = status;
    this.name = 'ApiError';
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const url = `${API_BASE}${path}`;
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
      body.error || 'UNKNOWN',
      body.message || `HTTP ${res.status}`,
      res.status
    );
  }

  return res.json();
}

function authHeaders(auth?: AuthHeaders): Record<string, string> {
  if (!auth) return {};
  return {
    'X-Identity': auth.identity,
    'X-Role': auth.role,
    'X-Signature': auth.signature,
  };
}

// ─── 卡片 ───

/** 上传卡片 */
export function uploadCard(data: UploadCardRequest): Promise<UploadCardResponse> {
  return request<UploadCardResponse>('/cards', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

/** 获取卡片（公开卡无需 auth，私有卡需要 auth headers） */
export function fetchCard(
  publicKey: string,
  auth?: AuthHeaders
): Promise<CardFetchResponse> {
  return request<CardFetchResponse>(`/cards/${publicKey}`, {
    method: 'GET',
    headers: {
      ...authHeaders(auth),
    },
  });
}

// ─── 公开卡片列表 ───

/** 获取公开卡片列表 */
export function fetchPublicCards(
  limit: number,
  offset = 0
): Promise<PublicCardListResponse> {
  return request<PublicCardListResponse>(
    `/cards/public?limit=${limit}&offset=${offset}`
  );
}

// ─── 抽取 ───

/** 抽取卡片 */
export function drawCard(data: DrawRequest): Promise<DrawResponse> {
  return request<DrawResponse>('/draw', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

// ─── 机会 ───

/** 领取未使用的机会 */
export function claimChances(data: ClaimRequest): Promise<ClaimResponse> {
  return request<ClaimResponse>('/chances/claim', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

// ─── 评论 ───

/** 获取评论列表 */
export function fetchComments(
  publicKey: string
): Promise<CommentsResponse> {
  return request<CommentsResponse>(`/cards/${publicKey}/comments`);
}

/** 发表评论（需要 auth headers） */
export function postComment(
  publicKey: string,
  data: PostCommentRequest,
  auth: AuthHeaders
): Promise<PostCommentResponse> {
  return request<PostCommentResponse>(`/cards/${publicKey}/comments`, {
    method: 'POST',
    body: JSON.stringify(data),
    headers: authHeaders(auth),
  });
}

export { ApiError };
