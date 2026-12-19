import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Loader2 } from 'lucide-react';
import '../styles/auth-card.css';

/**
 * Quên mật khẩu, bước 1 (canvas artboard 5C): gửi email xác nhận. Câu trả lời luôn giống nhau
 * để không lộ email nào có tài khoản. Dùng chung cho Admin và Guide (app mở trang này).
 */
export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const body = (await res.json().catch(() => null)) as { message?: string } | null;
      if (res.status === 429) setError('Bạn thử quá nhiều lần. Đợi khoảng 15 phút rồi thử lại.');
      else if (!res.ok) setError(body?.message ?? 'Chưa gửi được, vui lòng thử lại.');
      else
        setDone(
          body?.message ??
            'Nếu email này có trong hệ thống, bạn sẽ nhận được email trong vài phút.',
        );
    } catch {
      setError('Không thể kết nối đến máy chủ. Vui lòng thử lại.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-card-page">
      <section className="auth-card">
        <p className="auth-card-brand">
          <span aria-hidden="true">T</span> Tour Attendance
        </p>
        <h1>Quên mật khẩu</h1>
        {done ? (
          <>
            <div className="auth-card-success" role="status">
              <CheckCircle2 size={18} aria-hidden="true" />
              <span>{done}</span>
            </div>
            <p className="auth-card-sub">
              Mở email và bấm “Gửi mật khẩu mới cho tôi”. Mật khẩu hiện tại vẫn dùng được cho tới
              khi bạn xác nhận.
            </p>
          </>
        ) : (
          <form onSubmit={e => void submit(e)} className="auth-card-form">
            <p className="auth-card-sub">
              Nhập email đăng nhập. Chúng tôi gửi email xác nhận; bạn bấm nút trong email thì mới
              nhận mật khẩu mới.
            </p>
            <label htmlFor="forgot-email">Email đăng nhập</label>
            <input
              id="forgot-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={e => setEmail(e.target.value)}
              disabled={busy}
            />
            {error && <p className="auth-card-error">{error}</p>}
            <button type="submit" disabled={busy || !email.trim()}>
              {busy && <Loader2 size={16} className="spin" />} Gửi email xác nhận
            </button>
          </form>
        )}
        <Link to="/login" className="auth-card-back">
          ← Quay lại đăng nhập
        </Link>
      </section>
    </main>
  );
}
