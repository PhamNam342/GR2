/**
 * Gọi API NestJS (qua proxy /api của Vite hoặc Nginx).
 *
 * - Access token chỉ giữ trong bộ nhớ (không lưu localStorage để tránh bị đọc qua XSS).
 * - Refresh token của Admin nằm trong cookie HttpOnly `tour_rt`; khi gặp 401 gọi
 *   POST /api/auth/refresh (credentials: 'include') để lấy access token mới rồi gửi lại 1 lần.
 * - F5 trang → mất access token trong bộ nhớ → request đầu tiên bị 401 → tự refresh bằng cookie.
 */

let accessToken: string | null = null;
let refreshing: Promise<string | null> | null = null;

export function setAccessToken(token: string | null) {
  accessToken = token;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly body: unknown;

  constructor(status: number, message: string, code?: string, body?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.body = body;
  }
}

/** Gọi refresh một lần dù nhiều request cùng gặp 401 */
function refreshAccessToken(): Promise<string | null> {
  refreshing ??= fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' })
    .then(async res => {
      if (!res.ok) return null;
      const body = (await res.json()) as { accessToken?: string };
      return body.accessToken ?? null;
    })
    .catch(() => null)
    .then(token => {
      accessToken = token;
      refreshing = null;
      return token;
    });
  return refreshing;
}

async function send(path: string, init: RequestInit): Promise<Response> {
  const headers = new Headers(init.headers);
  // Ghi "Admin Web" vào mục Thiết bị đang đăng nhập (trang Tài khoản)
  headers.set('X-Client', 'admin-web');
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
  // FormData (tải file): để trình duyệt tự đặt multipart/form-data kèm boundary
  if (init.body && !(init.body instanceof FormData) && !headers.has('content-type')) {
    headers.set('content-type', 'application/json');
  }
  return fetch(path, { ...init, headers, credentials: 'include' });
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res = await send(path, init);

  if (res.status === 401 && path !== '/api/auth/refresh') {
    const token = await refreshAccessToken();
    if (!token) {
      // Hết phiên: về trang đăng nhập, giữ lại trang đang đứng để quay lại sau
      const next = encodeURIComponent(window.location.pathname);
      window.location.assign(`/login?next=${next}`);
      throw new ApiError(401, 'Phiên đăng nhập đã hết, vui lòng đăng nhập lại');
    }
    res = await send(path, init);
  }

  const body = (await res.json().catch(() => null)) as {
    message?: string | string[];
    code?: string;
  } | null;

  if (!res.ok) {
    const message = Array.isArray(body?.message)
      ? body.message.join(', ')
      : body?.message || `Lỗi máy chủ (${res.status})`;
    throw new ApiError(res.status, message, body?.code, body);
  }
  return body as T;
}

export function apiPost<T>(path: string, data: unknown): Promise<T> {
  return apiFetch<T>(path, { method: 'POST', body: JSON.stringify(data) });
}

export function apiPatch<T>(path: string, data: unknown): Promise<T> {
  return apiFetch<T>(path, { method: 'PATCH', body: JSON.stringify(data) });
}

export function apiDelete<T>(path: string): Promise<T> {
  return apiFetch<T>(path, { method: 'DELETE' });
}
