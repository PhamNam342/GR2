import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Loader2 } from 'lucide-react';
import '../styles/auth-card.css';

/**
 * Quên mật khẩu, bước 2 – mở từ link trong email. Phải bấm nút (POST) mới đổi mật khẩu,
 * để trình quét link của hộp thư không tự kích hoạt.
 */
export default function ForgotPasswordConfirmPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  async function confirm() {
    setBusy(true);
    try {
      const res = await fetch('/api/auth/forgot-password/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      });
      const body = (await res.json().catch(() => null)) as {
        message?: string;
        emailSent?: boolean;
      } | null;
      if (res.ok) {
        setResult({
          ok: true,
          text:
            body?.emailSent === false
              ? 'Đã tạo mật khẩu mới nhưng gửi email bị lỗi. Liên hệ Admin để được gửi lại.'
              : 'Đã gửi mật khẩu mới vào email của bạn. Dùng mật khẩu đó để đăng nhập.',
        });
      } else {
        setResult({
          ok: false,
          text: body?.message ?? 'Đường dẫn đã hết hạn hoặc đã được dùng.',
        });
      }
    } catch {
      setResult({ ok: false, text: 'Không thể kết nối đến máy chủ. Vui lòng thử lại.' });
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
        <h1>Nhận mật khẩu mới</h1>
        {!token ? (
          <p className="auth-card-error">Đường dẫn không hợp lệ. Hãy mở lại link trong email.</p>
        ) : result ? (
          result.ok ? (
            <div className="auth-card-success" role="status">
              <CheckCircle2 size={18} aria-hidden="true" />
              <span>{result.text}</span>
            </div>
          ) : (
            <>
              <p className="auth-card-error">{result.text}</p>
              <Link to="/quen-mat-khau" className="auth-card-back">
                Yêu cầu lại “Quên mật khẩu”
              </Link>
            </>
          )
        ) : (
          <div className="auth-card-form">
            <p className="auth-card-sub">
              Bấm nút dưới đây, hệ thống sẽ tạo mật khẩu mới và gửi vào email của bạn. Mật khẩu cũ
              hết hiệu lực và bạn sẽ được đăng xuất khỏi mọi thiết bị.
            </p>
            <button type="button" disabled={busy} onClick={() => void confirm()}>
              {busy && <Loader2 size={16} className="spin" />} Gửi mật khẩu mới cho tôi
            </button>
          </div>
        )}
        <Link to="/login" className="auth-card-back">
          ← Về trang đăng nhập Admin
        </Link>
      </section>
    </main>
  );
}
