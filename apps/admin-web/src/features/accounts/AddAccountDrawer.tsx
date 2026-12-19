import { useState, type FormEvent } from 'react';
import { Loader2, Mail, X } from 'lucide-react';
import type { AccountRole, CreateAccountResponse } from '@tour/shared';
import { Field, Notice } from '../../components/ui';
import { ApiError } from '../../lib/api';
import { createAccount } from './api';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Errors = Partial<Record<'fullName' | 'email' | 'phone' | 'role', string>>;

/** Drawer "Thêm tài khoản" (canvas artboard 2) – mật khẩu do hệ thống tạo và gửi qua email */
export default function AddAccountDrawer({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (result: CreateAccountResponse) => void;
}) {
  const [role, setRole] = useState<AccountRole>('GUIDE');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const local: Errors = {};
    if (!fullName.trim()) local.fullName = 'Nhập họ và tên';
    if (!EMAIL_RE.test(email.trim())) local.email = 'Email không hợp lệ';
    setErrors(local);
    setFormError(null);
    if (Object.keys(local).length) return;

    setBusy(true);
    try {
      onCreated(
        await createAccount({
          fullName: fullName.trim(),
          email: email.trim(),
          phone: phone.trim() || null,
          role,
        }),
      );
    } catch (err) {
      if (err instanceof ApiError && err.code === 'USER_INVALID') {
        const details = (err.body as { details?: { field: keyof Errors; message: string }[] })
          ?.details;
        setErrors(Object.fromEntries((details ?? []).map(d => [d.field, d.message])));
      } else if (err instanceof ApiError && err.code === 'USER_EMAIL_EXISTS') {
        setErrors({ email: err.message });
      } else {
        setFormError(err instanceof ApiError ? err.message : 'Không kết nối được máy chủ');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="acc-drawer-backdrop" role="presentation" onClick={() => !busy && onClose()}>
      <form
        className="acc-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-account-title"
        onClick={e => e.stopPropagation()}
        onSubmit={e => void submit(e)}
        noValidate
      >
        <header className="acc-drawer-head">
          <div style={{ flex: 1 }}>
            <h2 id="add-account-title" className="ui-card-title" style={{ fontSize: 18 }}>
              Thêm tài khoản
            </h2>
            <p className="ui-card-sub">
              Hệ thống tạo mật khẩu và gửi vào email; người dùng đăng nhập được ngay.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            aria-label="Đóng"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </header>

        <div className="acc-drawer-body">
          {formError && <Notice tone="error">{formError}</Notice>}

          <fieldset style={{ border: 0, margin: 0, padding: 0, display: 'grid', gap: 10 }}>
            <legend className="form-label" style={{ marginBottom: 10 }}>
              Vai trò
            </legend>
            {(
              [
                ['GUIDE', 'Guide', 'Chỉ dùng app điểm danh. Thấy các Trip mình được phân công.'],
                [
                  'ADMIN',
                  'Admin',
                  'Dùng Admin Web: tạo Trip, mở/đóng Round, quản lý xe và tài khoản.',
                ],
              ] as const
            ).map(([value, label, help]) => (
              <label
                key={value}
                className={`acc-role-option ${role === value ? 'is-selected' : ''}`}
              >
                <input
                  type="radio"
                  name="role"
                  checked={role === value}
                  onChange={() => setRole(value)}
                />
                <span>
                  <span className="ui-strong" style={{ display: 'block' }}>
                    {label}
                  </span>
                  <span className="muted">{help}</span>
                </span>
              </label>
            ))}
          </fieldset>

          <Field
            id="acc-name"
            label="Họ và tên"
            value={fullName}
            onChange={setFullName}
            error={errors.fullName}
            autoFocus
          />
          <Field
            id="acc-email"
            label="Email đăng nhập"
            type="email"
            value={email}
            onChange={setEmail}
            error={errors.email}
            help="Mật khẩu đăng nhập sẽ gửi tới địa chỉ này."
          />
          <Field
            id="acc-phone"
            label="Số điện thoại (không bắt buộc)"
            inputMode="tel"
            value={phone}
            onChange={setPhone}
            error={errors.phone}
            help="Guide khác gọi được trong app."
          />

          <div className="acc-info-box">
            <Mail size={20} style={{ flex: 'none', color: 'var(--c-brand)' }} />
            <div>
              <p className="ui-strong" style={{ margin: 0, color: 'var(--c-text)' }}>
                Mật khẩu gửi qua email
              </p>
              <p style={{ margin: '4px 0 0' }}>
                Hệ thống tạo mật khẩu ngẫu nhiên và gửi vào email trên. Người dùng đăng nhập được
                ngay; muốn thì đổi mật khẩu sau, không bắt buộc.
              </p>
            </div>
          </div>
          <Notice tone="info">
            Phân công Guide vào Trip làm ở màn Tạo Trip hoặc trong chi tiết Trip, không làm ở đây.
          </Notice>
        </div>

        <footer className="acc-drawer-foot">
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
            Hủy
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy && <Loader2 size={16} className="spin" />} Tạo và gửi mật khẩu
          </button>
        </footer>
      </form>
    </div>
  );
}
