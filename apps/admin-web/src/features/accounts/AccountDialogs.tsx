import { useEffect, useState, type ReactNode } from 'react';
import { KeyRound, Loader2, Lock, MailCheck } from 'lucide-react';
import type { AccountAssignment, AccountListItem, CreateAccountResponse } from '@tour/shared';
import { Notice } from '../../components/ui';
import { ApiError } from '../../lib/api';
import { getAccount, lockAccount, sendNewPassword } from './api';

/** Khung hộp thoại dùng chung (class .td-modal* trong styles/admin-ui.css) */
function Dialog({
  title,
  icon,
  tone = 'brand',
  busy,
  onClose,
  children,
  actions,
}: {
  title: string;
  icon: ReactNode;
  tone?: 'brand' | 'danger' | 'success';
  busy?: boolean;
  onClose: () => void;
  children: ReactNode;
  actions: ReactNode;
}) {
  const bg = {
    brand: 'var(--c-brand-subtle)',
    danger: 'var(--c-danger-bg)',
    success: 'var(--c-success-bg)',
  }[tone];
  return (
    <div className="td-modal-backdrop" role="presentation" onClick={() => !busy && onClose()}>
      <div
        className="td-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="acc-dialog-title"
        onClick={e => e.stopPropagation()}
      >
        <span
          aria-hidden="true"
          style={{
            width: 44,
            height: 44,
            borderRadius: '50%',
            background: bg,
            display: 'grid',
            placeItems: 'center',
          }}
        >
          {icon}
        </span>
        <h2 id="acc-dialog-title" className="ui-card-title">
          {title}
        </h2>
        {children}
        <div className="td-modal-actions">{actions}</div>
      </div>
    </div>
  );
}

const errorText = (err: unknown) =>
  err instanceof ApiError ? err.message : 'Không kết nối được máy chủ';

/** Sau khi tạo: mật khẩu đã gửi email (hoặc gửi lỗi) */
export function CreatedDialog({
  result,
  onClose,
}: {
  result: CreateAccountResponse;
  onClose: () => void;
}) {
  return (
    <Dialog
      title={`Đã tạo tài khoản ${result.user.fullName}`}
      icon={<MailCheck size={22} color={result.emailSent ? '#079455' : '#dc6803'} />}
      tone="success"
      onClose={onClose}
      actions={
        <button type="button" className="btn btn-primary" onClick={onClose}>
          Xong
        </button>
      }
    >
      {result.emailSent ? (
        <>
          <p className="ui-card-sub">
            Mật khẩu đăng nhập đã gửi tới <b>{result.user.email}</b>. Người dùng mở{' '}
            {result.user.role === 'GUIDE' ? 'app' : 'Admin Web'} và đăng nhập được ngay.
          </p>
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>
            Không thấy email? Bảo họ xem mục Thư rác, hoặc dùng “Gửi mật khẩu mới qua email”.
          </p>
        </>
      ) : (
        <Notice tone="warning" title="Chưa gửi được email">
          Tài khoản đã tạo nhưng gửi email lỗi. Kiểm tra cấu hình email (SMTP) rồi dùng “Gửi mật
          khẩu mới qua email” trong menu ⋯ của tài khoản.
        </Notice>
      )}
    </Dialog>
  );
}

/** Gửi mật khẩu mới qua email (artboard 4) */
export function ResetPasswordDialog({
  user,
  onClose,
  onDone,
}: {
  user: AccountListItem;
  onClose: () => void;
  onDone: (message: string, ok: boolean) => void;
}) {
  const [logoutAll, setLogoutAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const { emailSent } = await sendNewPassword(user.userId, logoutAll);
      onDone(
        emailSent
          ? `Đã gửi mật khẩu mới tới ${user.email}`
          : `Đã đặt mật khẩu mới nhưng gửi email tới ${user.email} lỗi – kiểm tra cấu hình email rồi thử lại`,
        emailSent,
      );
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  return (
    <Dialog
      title={`Gửi mật khẩu mới cho ${user.fullName}?`}
      icon={<KeyRound size={22} color="#316bee" />}
      busy={busy}
      onClose={onClose}
      actions={
        <>
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={onClose}>
            Hủy
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={() => void submit()}
          >
            {busy && <Loader2 size={16} className="spin" />} Gửi mật khẩu mới
          </button>
        </>
      }
    >
      <p className="ui-card-sub">
        Hệ thống gửi tới <b>{user.email}</b> một mật khẩu mới. Mật khẩu cũ hết hiệu lực ngay; người
        dùng có thể đổi lại sau nếu muốn.
      </p>
      <label className="acc-check">
        <input type="checkbox" checked={logoutAll} onChange={e => setLogoutAll(e.target.checked)} />
        <span>
          Đăng xuất khỏi mọi thiết bị ngay
          <span className="muted" style={{ display: 'block', fontSize: 13 }}>
            Dùng khi nghi lộ mật khẩu hoặc mất điện thoại. Guide đang điểm danh sẽ phải đăng nhập
            lại.
          </span>
        </span>
      </label>
      {error && <Notice tone="error">{error}</Notice>}
    </Dialog>
  );
}

/** Khóa tài khoản – cảnh báo xe đang phụ trách, nhập lại mật khẩu Admin (artboard 4) */
export function LockDialog({
  user,
  onClose,
  onDone,
}: {
  user: AccountListItem;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState<AccountAssignment[] | null>(null);

  useEffect(() => {
    let alive = true;
    getAccount(user.userId)
      .then(d => {
        if (!alive) return;
        setActive(
          d.assignments.filter(
            a =>
              (a.tripStatus === 'READY' || a.tripStatus === 'IN_PROGRESS') &&
              a.roundStatus !== 'CLOSED',
          ),
        );
      })
      .catch(() => alive && setActive([]));
    return () => {
      alive = false;
    };
  }, [user.userId]);

  async function submit() {
    if (!password) return setError('Nhập mật khẩu của bạn để xác nhận');
    setBusy(true);
    setError(null);
    try {
      await lockAccount(user.userId, password);
      onDone(`Đã khóa tài khoản ${user.fullName}`);
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 401
          ? 'Mật khẩu của bạn không đúng'
          : errorText(err),
      );
      setBusy(false);
    }
  }

  const opened = active?.find(a => a.roundStatus === 'OPENED');
  return (
    <Dialog
      title={`Khóa tài khoản ${user.fullName}?`}
      icon={<Lock size={22} color="#d92d20" />}
      tone="danger"
      busy={busy}
      onClose={onClose}
      actions={
        <>
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={onClose}>
            Hủy
          </button>
          <button
            type="button"
            className="btn btn-danger"
            disabled={busy}
            onClick={() => void submit()}
          >
            {busy && <Loader2 size={16} className="spin" />} Khóa tài khoản
          </button>
        </>
      }
    >
      <p className="ui-card-sub">
        Người này bị đăng xuất ngay khỏi mọi thiết bị và không đăng nhập lại được. Lịch sử điểm danh
        vẫn giữ nguyên. Bạn có thể mở khóa sau.
      </p>
      {active && active.length > 0 && (
        <Notice tone="warning" title={`Đang phụ trách ${active.length} lượt Xe × Round chưa đóng`}>
          {opened
            ? `${opened.busCode} – ${opened.tripName}, Round ${opened.roundNo} đang mở. `
            : `Gần nhất: ${active[0].busCode} – ${active[0].tripName}, Round ${active[0].roundNo}. `}
          Xe sẽ không có ai điểm danh cho tới khi bạn phân công Guide khác.
        </Notice>
      )}
      <div className="form-group">
        <label className="form-label" htmlFor="lock-password">
          Nhập lại mật khẩu của bạn để xác nhận
        </label>
        <input
          id="lock-password"
          className={`form-input ${error ? 'is-error' : ''}`}
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={e => setPassword(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && void submit()}
          autoFocus
        />
        {error && <span className="form-error">{error}</span>}
      </div>
    </Dialog>
  );
}
