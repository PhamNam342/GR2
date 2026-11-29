import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { API_URL } from './config';
import { secure } from './storage';

export interface SessionUser {
  userId: string;
  email: string;
  fullName: string;
  role: string;
}

interface Tokens {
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

/* ---- Phiên đăng nhập dùng chung cho API và MQTT (ngoài React để dùng trong realtime) ---- */
let session: Tokens | null = null;
let refreshing: Promise<Tokens | null> | null = null;
const listeners = new Set<(user: SessionUser | null) => void>();

function setSession(next: Tokens | null) {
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

async function readError(res: Response): Promise<ApiError> {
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
  return (await res.json()) as T;
}

/* ---- React ---- */

interface AuthValue {
  status: 'loading' | 'signedOut' | 'signedIn';
  user: SessionUser | null;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthValue['status']>('loading');
  const [user, setUser] = useState<SessionUser | null>(null);

  useEffect(() => {
    const onChange = (u: SessionUser | null) => {
      setUser(u);
      setStatus(u ? 'signedIn' : 'signedOut');
    };
    listeners.add(onChange);
    void secure
      .get(KEY)
      .then(raw => {
        session = raw ? (JSON.parse(raw) as Tokens) : null;
        onChange(session?.user ?? null);
      })
      .catch(() => onChange(null));
    return () => {
      listeners.delete(onChange);
    };
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    let res: Response;
    try {
      res = await fetch(`${API_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
      });
    } catch {
      throw new ApiError(0, `Không kết nối được máy chủ (${API_URL}). Kiểm tra mạng.`);
    }
    if (!res.ok) throw await readError(res);
    const tokens = (await res.json()) as Tokens;
    if (tokens.user.role !== 'GUIDE' && tokens.user.role !== 'ADMIN') {
      throw new ApiError(403, 'Tài khoản không có quyền dùng ứng dụng điểm danh');
    }
    setSession(tokens);
  }, []);

  const signOut = useCallback(async () => {
    const token = session?.accessToken;
    setSession(null);
    if (token) {
      // Thu hồi phiên trên server; lỗi mạng thì bỏ qua (token tự hết hạn)
      void fetch(`${API_URL}/api/auth/logout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => undefined);
    }
  }, []);

  const value = useMemo(() => ({ status, user, signIn, signOut }), [status, user, signIn, signOut]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth phải nằm trong AuthProvider');
  return ctx;
}
