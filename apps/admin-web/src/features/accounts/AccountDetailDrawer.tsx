import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, LogOut, Smartphone, Monitor, X } from 'lucide-react';
import type { AccountDetail, AccountListItem, AccountRole } from '@tour/shared';
import { Chip, Field, Notice } from '../../components/ui';
import { initials } from '../../components/ui/initials';
import { ApiError } from '../../lib/api';
import { getAccount, revokeAllSessions, revokeSession, updateAccount } from './api';
import { ROLE_LABEL, assignmentState, deviceLabel, lastSeen, statusOf } from './labels';

type Errors = Partial<Record<'fullName' | 'email' | 'phone' | 'role', string>>;

/** Drawer chi tiết tài khoản (canvas artboard 3): sửa thông tin, phân công, thiết bị */
export default function AccountDetailDrawer({
  userId,
  onClose,
  onChanged,
  onAction,
}: {
  userId: string;
  onClose: () => void;
  onChanged: (message?: string) => void;
  onAction: (kind: 'lock' | 'unlock' | 'reset', user: AccountListItem) => void;
}) {
  const [detail, setDetail] = useState<AccountDetail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    role: 'GUIDE' as AccountRole,
  });
  const [errors, setErrors] = useState<Errors>({});
  const [flash, setFlash] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const d = await getAccount(userId);
      setDetail(d);
      setForm({ fullName: d.fullName, email: d.email, phone: d.phone ?? '', role: d.role });
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.message : 'Không kết nối được máy chủ');
    }
  }, [userId]);

  useEffect(() => {
    void load();
  }, [load]);

  const dirty =
    detail !== null &&
    (form.fullName !== detail.fullName ||
      form.email !== detail.email ||
      form.phone !== (detail.phone ?? '') ||
      form.role !== detail.role);

  async function save() {
    if (!detail) return;
    setBusy('save');
    setErrors({});
    setFlash(null);
    try {
      const d = await updateAccount(detail.userId, {
        ...(form.fullName !== detail.fullName ? { fullName: form.fullName } : {}),
        ...(form.email !== detail.email ? { email: form.email } : {}),
        ...(form.phone !== (detail.phone ?? '') ? { phone: form.phone || null } : {}),
        ...(form.role !== detail.role ? { role: form.role } : {}),
      });
      setDetail(d);
      setForm({ fullName: d.fullName, email: d.email, phone: d.phone ?? '', role: d.role });
      setFlash({ tone: 'success', text: 'Đã lưu thay đổi' });
      onChanged();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'USER_INVALID') {
        const details = (err.body as { details?: { field: keyof Errors; message: string }[] })
          ?.details;
        setErrors(Object.fromEntries((details ?? []).map(d => [d.field, d.message])));
      } else if (err instanceof ApiError && err.code === 'USER_EMAIL_EXISTS') {
        setErrors({ email: err.message });
      } else {
        setFlash({
          tone: 'error',
          text: err instanceof ApiError ? err.message : 'Không kết nối được máy chủ',
        });
      }
    } finally {
      setBusy(null);
    }
  }

  async function logout(sid: string | 'all') {
    if (!detail) return;
    setBusy(sid);
    try {
      if (sid === 'all') await revokeAllSessions(detail.userId);
      else await revokeSession(detail.userId, sid);
      await load();
      setFlash({
        tone: 'success',
        text: sid === 'all' ? 'Đã đăng xuất mọi thiết bị' : 'Đã đăng xuất thiết bị',
      });
    } catch (err) {
      setFlash({
        tone: 'error',
        text: err instanceof ApiError ? err.message : 'Không kết nối được máy chủ',
      });
    } finally {
      setBusy(null);
    }
  }

  const st = detail ? statusOf(detail) : null;
  return (
    <div className="acc-drawer-backdrop" role="presentation" onClick={() => !busy && onClose()}>
      <div
        className="acc-drawer acc-drawer-wide"
        role="dialog"
        aria-modal="true"
        aria-label={detail ? `Tài khoản ${detail.fullName}` : 'Chi tiết tài khoản'}
        onClick={e => e.stopPropagation()}
      >
        <header
          className="acc-drawer-head"
          style={{ flexDirection: 'column', alignItems: 'stretch' }}
        >
          <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
            {detail && (
              <span
                className={`acc-avatar acc-avatar-lg ${detail.role === 'GUIDE' ? 'is-guide' : ''} ${detail.isActive ? '' : 'is-locked'}`}
              >
                {initials(detail.fullName)}
              </span>
            )}
            <div style={{ flex: 1, minWidth: 0 }}>
              <h2 className="ui-card-title" style={{ fontSize: 18 }}>
                {detail?.fullName ?? 'Đang tải…'}
              </h2>
              {detail && (
                <>
                  <p className="ui-card-sub">
                    {detail.email} · tạo {new Date(detail.createdAt).toLocaleDateString('vi-VN')}
                  </p>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                    <Chip tone={detail.role === 'ADMIN' ? 'brand' : 'neutral'}>
                      {ROLE_LABEL[detail.role]}
                    </Chip>
                    {st && <Chip tone={st.tone}>{st.label}</Chip>}
                    <Chip>
                      {detail.lastLoginAt
                        ? `Đăng nhập ${lastSeen(detail.lastLoginAt).toLowerCase()}`
                        : 'Chưa đăng nhập'}
                    </Chip>
                  </div>
                </>
              )}
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              aria-label="Đóng"
              onClick={onClose}
            >
              <X size={18} />
            </button>
          </div>
          {detail && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {detail.isActive ? (
                <>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => onAction('reset', detail)}
                  >
                    Gửi mật khẩu mới qua email
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={busy !== null || detail.sessions.length === 0}
                    onClick={() => void logout('all')}
                  >
                    Đăng xuất mọi thiết bị
                  </button>
                  {!detail.isSelf && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      style={{ color: 'var(--c-danger)', borderColor: 'var(--c-danger-border)' }}
                      onClick={() => onAction('lock', detail)}
                    >
                      Khóa tài khoản
                    </button>
                  )}
                </>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => onAction('unlock', detail)}
                >
                  Mở khóa tài khoản
                </button>
              )}
            </div>
          )}
        </header>

        <div className="acc-drawer-body">
          {loadError && <Notice tone="error">{loadError}</Notice>}
          {flash && <Notice tone={flash.tone}>{flash.text}</Notice>}

          {detail && (
            <>
              <section style={{ display: 'grid', gap: 14 }}>
                <h3 className="acc-section-title">Thông tin</h3>
                <div className="acc-grid-2">
                  <Field
                    id="d-name"
                    label="Họ và tên"
                    value={form.fullName}
                    onChange={v => setForm(f => ({ ...f, fullName: v }))}
                    error={errors.fullName}
                  />
                  <Field
                    id="d-phone"
                    label="Số điện thoại"
                    value={form.phone}
                    inputMode="tel"
                    onChange={v => setForm(f => ({ ...f, phone: v }))}
                    error={errors.phone}
                  />
                  <Field
                    id="d-email"
                    label="Email đăng nhập"
                    type="email"
                    value={form.email}
                    onChange={v => setForm(f => ({ ...f, email: v }))}
                    error={errors.email}
                  />
                  <div className="form-group">
                    <label className="form-label" htmlFor="d-role">
                      Vai trò
                    </label>
                    <select
                      id="d-role"
                      className="form-select"
                      value={form.role}
                      disabled={detail.isSelf}
                      onChange={e => setForm(f => ({ ...f, role: e.target.value as AccountRole }))}
                    >
                      <option value="GUIDE">Guide</option>
                      <option value="ADMIN">Admin</option>
                    </select>
                    {detail.isSelf && (
                      <span className="form-help">Không tự đổi vai trò của mình</span>
                    )}
                  </div>
                </div>
                <p className="muted" style={{ margin: 0, fontSize: 12 }}>
                  Đổi email hoặc vai trò sẽ đăng xuất người này khỏi mọi thiết bị.
                </p>
              </section>

              {detail.role === 'GUIDE' && (
                <section style={{ display: 'grid', gap: 12 }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'baseline',
                    }}
                  >
                    <h3 className="acc-section-title">Phân công</h3>
                    <span className="muted" style={{ fontSize: 12 }}>
                      Chỉ xem · sửa trong chi tiết Trip
                    </span>
                  </div>
                  {detail.assignments.length === 0 ? (
                    <p className="muted" style={{ margin: 0 }}>
                      Chưa được phân công vào Trip nào.
                    </p>
                  ) : (
                    <div className="ui-table-wrap">
                      <table className="ui-table">
                        <thead>
                          <tr>
                            <th style={{ width: '34%' }}>Trip</th>
                            <th style={{ width: '30%' }}>Round</th>
                            <th style={{ width: '12%' }}>Xe</th>
                            <th style={{ width: '24%' }}>Trạng thái</th>
                          </tr>
                        </thead>
                        <tbody>
                          {detail.assignments.map(a => {
                            const state = assignmentState(a);
                            return (
                              <tr key={`${a.roundId}-${a.tripBusId}`}>
                                <td>
                                  <Link className="link-button" to={`/trips/${a.tripId}`}>
                                    {a.tripName}
                                  </Link>
                                </td>
                                <td>
                                  Round {a.roundNo} · {a.roundTitle}
                                </td>
                                <td>{a.busCode}</td>
                                <td className={state.className}>{state.text}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              )}

              <section style={{ display: 'grid', gap: 12 }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'baseline',
                  }}
                >
                  <h3 className="acc-section-title">Thiết bị đang đăng nhập</h3>
                  <span className="muted" style={{ fontSize: 12 }}>
                    {detail.sessions.length} phiên
                  </span>
                </div>
                {detail.sessions.length === 0 ? (
                  <p className="muted" style={{ margin: 0 }}>
                    Không có thiết bị nào đang đăng nhập.
                  </p>
                ) : (
                  <div className="acc-list-box">
                    {detail.sessions.map(s => (
                      <div key={s.sid} className="acc-device">
                        {s.client === 'admin-web' ? (
                          <Monitor size={20} color="#475467" aria-hidden="true" />
                        ) : (
                          <Smartphone size={20} color="#475467" aria-hidden="true" />
                        )}
                        <div style={{ flex: 1 }}>
                          <div className="ui-strong">{deviceLabel(s)}</div>
                          <div className="muted">
                            Hoạt động {lastSeen(s.lastSeenAt).toLowerCase()}
                            {s.createdAt &&
                              ` · đăng nhập ${new Date(s.createdAt).toLocaleDateString('vi-VN')}`}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ color: 'var(--c-danger)' }}
                          disabled={busy !== null}
                          onClick={() => void logout(s.sid)}
                        >
                          {busy === s.sid ? (
                            <Loader2 size={14} className="spin" />
                          ) : (
                            <LogOut size={14} />
                          )}{' '}
                          Đăng xuất
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </>
          )}
        </div>

        <footer className="acc-drawer-foot">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onClose}
            disabled={busy !== null}
          >
            Đóng
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!dirty || busy !== null}
            onClick={() => void save()}
          >
            {busy === 'save' && <Loader2 size={16} className="spin" />} Lưu thay đổi
          </button>
        </footer>
      </div>
    </div>
  );
}
