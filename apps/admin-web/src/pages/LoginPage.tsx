import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import '../styles/login.css';
import { setAccessToken } from '../lib/api';

type LoginFeedback = { tone: 'error' | 'success'; message: string } | null;

function Brand({ inverse = false }: { inverse?: boolean }) {
  return (
    <Link
      className={`brand login-brand${inverse ? ' login-brand-inverse' : ''}`}
      to="/"
      aria-label="Tour Attendance, về trang chủ"
    >
      <span className="brand-mark" aria-hidden="true">
        <span />
      </span>
      <span>
        Tour <b>Attendance</b>
      </span>
    </Link>
  );
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="8" r="7" fill="currentColor" />
      <path
        d="m4.6 8.1 2.2 2.1 4.5-4.6"
        fill="none"
        stroke="white"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function EyeIcon({ hidden }: { hidden: boolean }) {
  return hidden ? (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M3 3l18 18M10.6 10.7a2 2 0 0 0 2.7 2.7M9.9 5.2A10.9 10.9 0 0 1 12 5c5 0 8.5 4.1 9.5 6.2a1.8 1.8 0 0 1 0 1.6 12.4 12.4 0 0 1-3.2 3.9M6.2 6.3a12.8 12.8 0 0 0-3.7 4.9 1.8 1.8 0 0 0 0 1.6C3.5 14.9 7 19 12 19c1 0 2-.2 2.8-.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M2.5 12s3.4-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.4 6.5-9.5 6.5S2.5 12 2.5 12Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="12" r="2.7" fill="none" stroke="currentColor" strokeWidth="1.7" />
    </svg>
  );
}

function LoginPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<LoginFeedback>(null);
  const [invalidPassword, setInvalidPassword] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);
    setInvalidPassword(false);
    setLoading(true);

    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Client': 'admin-web' },
        credentials: 'include',
        body: JSON.stringify({ email, password, remember }),
      });

      const result = (await response.json().catch(() => null)) as {
        message?: string;
        code?: string;
        accessToken?: string;
      } | null;
      if (response.status === 401 && result?.code === 'ACCOUNT_LOCKED') {
        setFeedback({
          tone: 'error',
          message: result.message ?? 'Tài khoản đã bị khóa. Liên hệ Admin để mở khóa.',
        });
      } else if (response.status === 401) {
        setInvalidPassword(true);
        setFeedback({
          tone: 'error',
          message: 'Email hoặc mật khẩu không đúng. Vui lòng thử lại.',
        });
      } else if (!response.ok) {
        setFeedback({
          tone: 'error',
          message: result?.message || 'Chưa thể đăng nhập lúc này. Vui lòng thử lại sau.',
        });
      } else {
        // Access token giữ trong bộ nhớ; refresh token nằm trong cookie HttpOnly (Admin)
        setAccessToken(result?.accessToken ?? null);
        setFeedback({ tone: 'success', message: 'Đăng nhập thành công.' });
        const next = new URLSearchParams(window.location.search).get('next');
        navigate(next && next.startsWith('/') ? next : '/trips');
      }
    } catch {
      setFeedback({ tone: 'error', message: 'Không thể kết nối đến máy chủ. Vui lòng thử lại.' });
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="login-page">
      <aside className="login-aside">
        <div className="login-aside-decoration" aria-hidden="true">
          <span className="geo-circle geo-circle-one" />
          <span className="geo-circle geo-circle-two" />
          <span className="geo-ring geo-ring-one" />
          <span className="geo-ring geo-ring-two" />
          <span className="geo-cross geo-cross-one">+</span>
          <span className="geo-cross geo-cross-two">+</span>
          <span className="geo-square" />
        </div>
        <div className="login-aside-content">
          <Brand inverse />
          <div className="login-aside-message">
            <span className="login-aside-kicker">ĐIỀU HÀNH CHUYẾN ĐI, THẬT NHẸ NHÀNG</span>
            <h1>Điểm danh tour nhanh, chính xác, đồng bộ mọi nơi.</h1>
            <ul className="login-benefits">
              <li>
                <CheckIcon />
                <span>Mỗi xe, mỗi Round có Guide riêng</span>
              </li>
              <li>
                <CheckIcon />
                <span>Điểm danh được cả khi mất mạng</span>
              </li>
              <li>
                <CheckIcon />
                <span>Quản lý trên web hoặc Google Sheets</span>
              </li>
            </ul>
          </div>
          <p className="login-aside-footnote">
            Một chuyến đi suôn sẻ bắt đầu từ những điều rõ ràng.
          </p>
        </div>
        <div className="login-aside-bottom" aria-hidden="true">
          <span>TA</span>
          <i>✳</i>
        </div>
      </aside>

      <section className="login-main" aria-labelledby="login-title">
        <div className="login-mobile-brand">
          <Brand />
        </div>
        <div className="login-content">
          <div className="login-heading">
            <span className="login-heading-mark" aria-hidden="true">
              <span className="brand-mark">
                <span />
              </span>
            </span>
            <p className="login-eyebrow">CHÀO MỪNG BẠN TRỞ LẠI</p>
            <h2 id="login-title">Đăng nhập</h2>
            <p className="login-description">Dùng tài khoản Admin hoặc Guide được Admin cấp.</p>
          </div>

          <form className="login-form" onSubmit={handleSubmit}>
            {feedback && (
              <div
                className={`login-alert login-alert-${feedback.tone}`}
                role={feedback.tone === 'error' ? 'alert' : 'status'}
              >
                {feedback.message}
              </div>
            )}
            <div className="form-field">
              <label htmlFor="login-email">Email</label>
              <input
                id="login-email"
                name="email"
                type="email"
                autoComplete="username"
                placeholder="name@company.com"
                value={email}
                onChange={event => setEmail(event.target.value)}
                required
                disabled={loading}
              />
            </div>
            <div className="form-field">
              <label htmlFor="login-password">Mật khẩu</label>
              <div className={`password-input${invalidPassword ? ' has-error' : ''}`}>
                <input
                  id="login-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Nhập mật khẩu"
                  value={password}
                  onChange={event => {
                    setPassword(event.target.value);
                    setInvalidPassword(false);
                  }}
                  required
                  minLength={6}
                  disabled={loading}
                  aria-invalid={invalidPassword}
                  aria-describedby={invalidPassword ? 'password-error' : undefined}
                />
                <button
                  className="password-toggle"
                  type="button"
                  onClick={() => setShowPassword(current => !current)}
                  aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  aria-pressed={showPassword}
                  disabled={loading}
                >
                  <EyeIcon hidden={showPassword} />
                </button>
              </div>
              {invalidPassword && (
                <span className="field-error" id="password-error">
                  Mật khẩu không khớp với email này.
                </span>
              )}
            </div>
            <div className="login-options">
              <label className="remember-option">
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={event => setRemember(event.target.checked)}
                  disabled={loading}
                />
                <span className="custom-checkbox" aria-hidden="true">
                  <svg viewBox="0 0 12 12">
                    <path d="m2.2 6.2 2.2 2.1 5-5" />
                  </svg>
                </span>
                <span>Ghi nhớ đăng nhập</span>
              </label>
              <Link to="/quen-mat-khau">Quên mật khẩu?</Link>
            </div>
            <button
              className="login-submit"
              type="submit"
              disabled={loading || !email || !password}
            >
              {loading ? (
                <>
                  <span className="login-spinner" aria-hidden="true" />
                  Đang đăng nhập…
                </>
              ) : (
                'Đăng nhập'
              )}
            </button>
          </form>

          <Link className="back-home" to="/">
            <span aria-hidden="true">←</span> Về trang chủ
          </Link>
          <p className="login-help">Guide điểm danh trên điện thoại bằng cùng tài khoản này.</p>
        </div>
        <footer className="login-footer">
          <span>© 2026 Tour Attendance</span>
          <span>Bảo mật &amp; đồng bộ đáng tin cậy.</span>
        </footer>
      </section>
    </main>
  );
}

export default LoginPage;
