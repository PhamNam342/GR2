import { Platform } from 'react-native';
import { API_URL } from './config';
import { secure } from '../storage/storage';

export interface SessionUser {
  userId: string;
  email: string;
  fullName: string;
  role: string;
}

export interface Tokens {
  accessToken: string;
  refreshToken: string;
  user: SessionUser;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
  ) {
    super(message);
  }
}

const KEY = 'tour.session';

/** Server ghi nhận thiết bị đăng nhập (màn "Thiết bị đang đăng nhập" của Admin) */
export const CLIENT_HEADERS: Record<string, string> = {
  'X-Client': 'guide-app',
  'X-Platform': Platform.OS,
};

/* ---- Phiên đăng nhập dùng chung cho API và MQTT (ngoài React để dùng trong realtime) ---- */
let session: Tokens | null = null;
let refreshing: Promise<Tokens | null> | null = null;
const listeners = new Set<(user: SessionUser | null) => void>();

export function setSession(next: Tokens | null) {
  session = next;
  void (next ? secure.set(KEY, JSON.stringify(next)) : secure.remove(KEY));
  listeners.forEach(l => l(next?.user ?? null));
}

/** Hết hạn trong < 60 giây coi như hết hạn (đọc exp trong JWT, không kiểm tra chữ ký) */
function expiresSoon(token: string): boolean {
  try {
    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return typeof payload.exp !== 'number' || payload.exp * 1000 - Date.now() < 60_000;
  } catch {
    return true;
  }
}

export async function readError(res: Response): Promise<ApiError> {
  let body: { message?: string | string[]; code?: string } = {};
  try {
    body = await res.json();
  } catch {
    // không có body JSON
  }
  const message = Array.isArray(body.message) ? body.message[0] : body.message;
  return new ApiError(res.status, message ?? `Lỗi máy chủ (${res.status})`, body.code);
}

/** Đổi refresh token lấy access token mới; nhiều request cùng lúc chỉ gọi một lần */
function refresh(): Promise<Tokens | null> {
  if (!session) return Promise.resolve(null);
  const current = session;
  refreshing ??= fetch(`${API_URL}/api/auth/refresh`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ refreshToken: current.refreshToken }),
  })
    .then(async res => {
      if (res.status === 401) {
        setSession(null); // refresh token hết hạn / bị thu hồi → đăng nhập lại
        return null;
      }
      if (!res.ok) throw await readError(res);
      const body = (await res.json()) as Tokens;
      const next = { ...body, user: body.user ?? current.user };
      setSession(next);
      return next;
    })
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

/** Access token còn hạn (tự làm mới); null nếu đã đăng xuất. Mất mạng → trả token cũ */
export async function getAccessToken(): Promise<string | null> {
  if (!session) return null;
  if (!expiresSoon(session.accessToken)) return session.accessToken;
  try {
    return (await refresh())?.accessToken ?? null;
  } catch {
    return session?.accessToken ?? null;
  }
}

export function currentUser(): SessionUser | null {
  return session?.user ?? null;
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const call = async (token: string | null) => {
    const headers = new Headers(init.headers);
    for (const [k, v] of Object.entries(CLIENT_HEADERS)) headers.set(k, v);
    if (token) headers.set('Authorization', `Bearer ${token}`);
    if (init.body) headers.set('content-type', 'application/json');
    return fetch(`${API_URL}${path}`, { ...init, headers });
  };
  let res: Response;
  try {
    res = await call(await getAccessToken());
    if (res.status === 401 && session) {
      const next = await refresh();
      if (!next) throw new ApiError(401, 'Phiên đăng nhập đã hết hạn');
      res = await call(next.accessToken);
    }
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(0, 'Không kết nối được máy chủ. Kiểm tra mạng.');
  }
  if (!res.ok) throw await readError(res);
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

/** Lắng nghe đăng nhập / đăng xuất (AuthProvider); trả hàm hủy */
export function onSessionChange(listener: (user: SessionUser | null) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Đọc phiên đã lưu khi mở app (không ghi lại, không báo listener) */
export async function restoreSession(): Promise<SessionUser | null> {
  const raw = await secure.get(KEY);
  session = raw ? (JSON.parse(raw) as Tokens) : null;
  return session?.user ?? null;
}

/** Access token hiện tại, không làm mới – dùng khi đăng xuất */
export function currentAccessToken(): string | null {
  return session?.accessToken ?? null;
}
