import { useState } from 'react';
import { KeyRound, Loader2 } from 'lucide-react';
import { passwordProblems } from '@tour/shared';
import { Notice } from '../../components/ui';
import { ApiError } from '../../lib/api';
import { changeOwnPassword } from './api';

/** Admin tự đổi mật khẩu (menu tài khoản trên TopBar) – không bắt buộc */
export default function ChangePasswordDialog({
  onClose,
  onDone,
}: {
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [logoutOthers, setLogoutOthers] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const rules = [
    { label: 'Ít nhất 8 ký tự', ok: next.length >= 8 },
    { label: 'Có cả chữ và số', ok: /[A-Za-z]/.test(next) && /\d/.test(next) },
    { label: 'Khác mật khẩu hiện tại', ok: next !== '' && next !== current },
  ];
  const mismatch = again !== '' && again !== next;
  const canSubmit =
    current !== '' && passwordProblems(next, { current }).length === 0 && again === next && !busy;

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const res = await changeOwnPassword({
        currentPassword: current,
        newPassword: next,
        logoutOthers,
      });
      onDone(
        res.loggedOutDevices > 0
          ? `Đã đổi mật khẩu và đăng xuất ${res.loggedOutDevices} thiết bị khác`
          : 'Đã đổi mật khẩu',
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không kết nối được máy chủ');
      setBusy(false);
    }
  }

  return (
    <div className="td-modal-backdrop" role="presentation" onClick={() => !busy && onClose()}>
      <form
        className="td-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="change-pw-title"
        onClick={e => e.stopPropagation()}
        onSubmit={e => {
          e.preventDefault();
          if (canSubmit) void submit();
        }}
      >
        <span
          aria-hidden="true"
          style={{
            width: 44,
            height: 44,
            borderRadius: '50%',
            background: 'var(--c-brand-subtle)',
            display: 'grid',
            placeItems: 'center',
          }}
        >
          <KeyRound size={22} color="#316bee" />
        </span>
        <h2 id="change-pw-title" className="ui-card-title">
          Đổi mật khẩu
        </h2>
        <div className="form-group">
          <label className="form-label" htmlFor="cp-current">
            Mật khẩu hiện tại
          </label>
          <input
            id="cp-current"
            className="form-input"
            type="password"
            autoComplete="current-password"
            value={current}
            onChange={e => setCurrent(e.target.value)}
            autoFocus
          />
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="cp-next">
            Mật khẩu mới
          </label>
          <input
            id="cp-next"
            className="form-input"
            type="password"
            autoComplete="new-password"
            value={next}
            onChange={e => setNext(e.target.value)}
          />
          <ul
            style={{
              margin: '4px 0 0',
              padding: 0,
              listStyle: 'none',
              fontSize: 13,
              display: 'grid',
              gap: 4,
            }}
          >
            {rules.map(r => (
              <li key={r.label} className={r.ok ? 'acc-ok' : 'muted'}>
                {r.ok ? '✓' : '○'} {r.label}
              </li>
            ))}
          </ul>
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="cp-again">
            Nhập lại mật khẩu mới
          </label>
          <input
            id="cp-again"
            className={`form-input ${mismatch ? 'is-error' : ''}`}
            type="password"
            autoComplete="new-password"
            value={again}
            onChange={e => setAgain(e.target.value)}
          />
          {mismatch && <span className="form-error">Hai mật khẩu chưa khớp</span>}
        </div>
        <label className="acc-check">
          <input
            type="checkbox"
            checked={logoutOthers}
            onChange={e => setLogoutOthers(e.target.checked)}
          />
          <span>Đăng xuất các thiết bị khác</span>
        </label>
        {error && <Notice tone="error">{error}</Notice>}
        <div className="td-modal-actions">
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={onClose}>
            Hủy
          </button>
          <button type="submit" className="btn btn-primary" disabled={!canSubmit}>
            {busy && <Loader2 size={16} className="spin" />} Lưu mật khẩu mới
          </button>
        </div>
      </form>
    </div>
  );
}
