import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import {
  ApiError,
  CLIENT_HEADERS,
  currentAccessToken,
  onSessionChange,
  readError,
  restoreSession,
  setSession,
  type SessionUser,
  type Tokens,
} from '../../lib/api';
import { API_URL } from '../../lib/config';

/** Trạng thái đăng nhập cho giao diện; phiên và token nằm ở lib/api.ts (dùng chung với MQTT) */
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
    const unsubscribe = onSessionChange(onChange);
    void restoreSession()
      .then(onChange)
      .catch(() => onChange(null));
    return unsubscribe;
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    let res: Response;
    try {
      res = await fetch(`${API_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...CLIENT_HEADERS },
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
    const token = currentAccessToken();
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
