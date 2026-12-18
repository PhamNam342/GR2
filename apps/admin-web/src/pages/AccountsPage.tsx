import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  MoreHorizontal,
  Plus,
  RefreshCw,
  Search,
  SearchX,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react';
import type {
  AccountListItem,
  AccountListResponse,
  AccountRole,
  AccountStatusFilter,
  CreateAccountResponse,
} from '@tour/shared';
import { Chip, EmptyState, Notice, PageHeader, StatCard } from '../components/ui';
import { initials } from '../components/ui/initials';
import { ApiError } from '../lib/api';
import AccountDetailDrawer from '../features/accounts/AccountDetailDrawer';
import {
  CreatedDialog,
  LockDialog,
  ResetPasswordDialog,
} from '../features/accounts/AccountDialogs';
import AddAccountDrawer from '../features/accounts/AddAccountDrawer';
import { listAccounts, unlockAccount } from '../features/accounts/api';
import { ROLE_LABEL, assignmentState, lastSeen, statusOf } from '../features/accounts/labels';
import '../features/accounts/accounts.css';

const PAGE_SIZE = 20;
const STATUS_OPTIONS: { value: AccountStatusFilter | 'ALL'; label: string }[] = [
  { value: 'ALL', label: 'Tất cả' },
  { value: 'active', label: 'Hoạt động' },
  { value: 'never_logged_in', label: 'Chưa đăng nhập lần nào' },
  { value: 'locked', label: 'Đã khóa' },
];

type Dialog =
  | { kind: 'lock' | 'reset'; user: AccountListItem }
  | { kind: 'created'; result: CreateAccountResponse }
  | null;

/** Trang Tài khoản (canvas "Quản lý tài khoản", artboard 1) */
export default function AccountsPage() {
  const [params, setParams] = useSearchParams();
  const role = (params.get('role') as AccountRole | null) ?? 'ALL';
  const status = (params.get('status') as AccountStatusFilter | null) ?? 'ALL';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const [search, setSearch] = useState(params.get('q') ?? '');

  const [data, setData] = useState<AccountListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [flash, setFlash] = useState<{
    tone: 'success' | 'error' | 'warning';
    text: string;
  } | null>(null);

  const setParam = useCallback(
    (patch: Record<string, string | null>) => {
      setParams(prev => {
        const next = new URLSearchParams(prev);
        for (const [k, v] of Object.entries(patch)) {
          if (v === null || v === '' || v === 'ALL') next.delete(k);
          else next.set(k, v);
        }
        if (!('page' in patch)) next.delete('page');
        return next;
      });
    },
    [setParams],
  );

  // Tìm kiếm: chờ gõ xong 300 ms mới gọi API
  useEffect(() => {
    const t = setTimeout(() => {
      if (search.trim() !== (params.get('q') ?? '')) setParam({ q: search.trim() || null });
    }, 300);
    return () => clearTimeout(t);
  }, [search, params, setParam]);

  const q = params.get('q') ?? '';
  useEffect(() => {
    let alive = true;
    setLoading(true);
    listAccounts({ role, status, q, page, pageSize: PAGE_SIZE })
      .then(res => {
        if (!alive) return;
        setData(res);
        setError(null);
      })
      .catch(
        err =>
          alive && setError(err instanceof ApiError ? err.message : 'Không kết nối được máy chủ'),
      )
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [role, status, q, page, reloadKey]);

  // Đóng menu ⋯ khi bấm ra ngoài
  const menuRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!menuFor) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuFor(null);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenuFor(null);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuFor]);

  const reload = () => setReloadKey(k => k + 1);

  async function unlock(user: AccountListItem) {
    try {
      await unlockAccount(user.userId);
      setFlash({
        tone: 'success',
        text: `Đã mở khóa ${user.fullName}. Người này đăng nhập lại bằng mật khẩu cũ.`,
      });
      reload();
    } catch (err) {
      setFlash({
        tone: 'error',
        text: err instanceof ApiError ? err.message : 'Không kết nối được máy chủ',
      });
    }
  }

  function action(kind: 'lock' | 'unlock' | 'reset', user: AccountListItem) {
    setMenuFor(null);
    if (kind === 'unlock') void unlock(user);
    else setDialog({ kind, user });
  }

  const counts = data?.counts;
  const items = data?.items ?? [];
  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;
  const filtered = role !== 'ALL' || status !== 'ALL' || q !== '';

  return (
    <div className="ui-page">
      <PageHeader
        title="Tài khoản"
        subtitle="Admin quản lý hệ thống và Guide điểm danh trên app. Guide mới cũng được tạo tự động khi tạo Trip."
        actions={
          <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}>
            <Plus size={16} /> Thêm tài khoản
          </button>
        }
      />

      {flash && (
        <Notice
          tone={flash.tone}
          action={
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setFlash(null)}>
              Đóng
            </button>
          }
        >
          {flash.text}
        </Notice>
      )}

      <div className="ui-stat-grid">
        <StatCard icon={Users} label="Tổng tài khoản" value={counts?.all ?? '—'} />
        <StatCard icon={ShieldCheck} tone="brand" label="Admin" value={counts?.admin ?? '—'} />
        <StatCard
          icon={UserCheck}
          tone="success"
          label="Guide"
          value={counts?.guide ?? '—'}
          caption={
            counts ? `${counts.guidesOnRunningTrips} đang phụ trách Trip đang chạy` : undefined
          }
        />
        <StatCard
          icon={AlertTriangle}
          tone="warning"
          label="Cần chú ý"
          value={counts ? counts.neverLoggedIn + counts.locked : '—'}
          caption={
            counts
              ? `${counts.neverLoggedIn} chưa đăng nhập lần nào · ${counts.locked} đã khóa`
              : undefined
          }
        />
      </div>

      <section className="ui-card ui-card-flush">
        <div className="ui-card-head" style={{ padding: '14px 16px', flexWrap: 'wrap', gap: 12 }}>
          <div className="ui-segmented" role="group" aria-label="Lọc vai trò">
            {(['ALL', 'ADMIN', 'GUIDE'] as const).map(r => (
              <button
                key={r}
                type="button"
                aria-pressed={role === r}
                onClick={() => setParam({ role: r })}
              >
                {r === 'ALL' ? 'Tất cả' : ROLE_LABEL[r]}
                {counts && (
                  <span className="muted">
                    {' '}
                    {r === 'ALL' ? counts.all : r === 'ADMIN' ? counts.admin : counts.guide}
                  </span>
                )}
              </button>
            ))}
          </div>
          <label
            style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}
            className="muted"
          >
            Trạng thái
            <select
              className="form-select"
              style={{ height: 36, width: 'auto' }}
              value={status}
              onChange={e => setParam({ status: e.target.value })}
            >
              {STATUS_OPTIONS.map(o => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <span style={{ flex: 1 }} />
          <div style={{ position: 'relative', width: 300, maxWidth: '100%' }}>
            <Search
              size={16}
              className="muted"
              style={{ position: 'absolute', left: 12, top: 12 }}
            />
            <input
              className="form-input"
              style={{ paddingLeft: 36 }}
              type="search"
              value={search}
              placeholder="Tìm theo tên, email, SĐT"
              aria-label="Tìm tài khoản"
              onChange={e => setSearch(e.target.value)}
            />
          </div>
        </div>

        {error ? (
          <div style={{ padding: 20 }}>
            <Notice
              tone="error"
              title="Không tải được danh sách tài khoản"
              action={
                <button type="button" className="btn btn-secondary btn-sm" onClick={reload}>
                  <RefreshCw size={16} /> Thử lại
                </button>
              }
            >
              {error}
            </Notice>
          </div>
        ) : !loading && items.length === 0 ? (
          <EmptyState
            icon={SearchX}
            title={filtered ? 'Không có tài khoản phù hợp' : 'Chưa có tài khoản nào'}
            description={filtered ? 'Thử từ khóa khác hoặc bỏ bộ lọc.' : undefined}
            actions={
              filtered && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    setSearch('');
                    setParams(new URLSearchParams());
                  }}
                >
                  Xóa bộ lọc
                </button>
              )
            }
          />
        ) : (
          <div className="ui-table-wrap" style={{ border: 0, borderRadius: 0 }}>
            <table className="ui-table" style={{ minWidth: 960 }}>
              <thead>
                <tr>
                  <th style={{ width: '27%' }}>Tài khoản</th>
                  <th style={{ width: '9%' }}>Vai trò</th>
                  <th style={{ width: '12%' }}>Số điện thoại</th>
                  <th style={{ width: '22%' }}>Đang phụ trách</th>
                  <th style={{ width: '12%' }}>Trạng thái</th>
                  <th style={{ width: '13%' }}>Đăng nhập gần nhất</th>
                  <th style={{ width: '5%' }}>
                    <span className="sr-only">Thao tác</span>
                  </th>
                </tr>
              </thead>
              <tbody aria-busy={loading}>
                {loading && !data
                  ? Array.from({ length: 5 }, (_, i) => (
                      <tr key={i}>
                        {Array.from({ length: 7 }, (_, j) => (
                          <td key={j}>
                            <span
                              className="ui-skeleton"
                              style={{ display: 'block', height: 14 }}
                            />
                          </td>
                        ))}
                      </tr>
                    ))
                  : items.map(u => {
                      const st = statusOf(u);
                      const a = u.currentAssignment;
                      return (
                        <tr
                          key={u.userId}
                          className="td-row-link"
                          onClick={() => setDetailId(u.userId)}
                        >
                          <td>
                            <div className="acc-person">
                              <span
                                className={`acc-avatar ${u.role === 'GUIDE' ? 'is-guide' : ''} ${u.isActive ? '' : 'is-locked'}`}
                              >
                                {initials(u.fullName)}
                              </span>
                              <div style={{ minWidth: 0 }}>
                                <button
                                  type="button"
                                  className="link-button acc-person-name"
                                  style={{ color: 'var(--c-text)' }}
                                  onClick={e => {
                                    e.stopPropagation();
                                    setDetailId(u.userId);
                                  }}
                                >
                                  {u.fullName}
                                </button>
                                {u.isSelf && <span className="muted"> (bạn)</span>}
                                <div className="acc-person-sub">{u.email}</div>
                              </div>
                            </div>
                          </td>
                          <td>
                            <Chip tone={u.role === 'ADMIN' ? 'brand' : 'neutral'}>
                              {ROLE_LABEL[u.role]}
                            </Chip>
                          </td>
                          <td>{u.phone ?? <span className="muted">—</span>}</td>
                          <td>
                            {a ? (
                              <>
                                <div style={{ fontWeight: 500 }}>
                                  {a.tripName} · {a.busCode}
                                </div>
                                <div
                                  className={assignmentState(a).className}
                                  style={{ fontSize: 12 }}
                                >
                                  {assignmentState(a).text}
                                </div>
                              </>
                            ) : (
                              <span className="muted">
                                {u.role === 'GUIDE' ? 'Chưa phân công' : '—'}
                              </span>
                            )}
                          </td>
                          <td>
                            <Chip tone={st.tone}>{st.label}</Chip>
                          </td>
                          <td>
                            {u.lastLoginAt ? (
                              lastSeen(u.lastLoginAt)
                            ) : u.isActive ? (
                              <Chip tone="warning">Chưa đăng nhập</Chip>
                            ) : (
                              <span className="muted">—</span>
                            )}
                          </td>
                          <td onClick={e => e.stopPropagation()}>
                            <div
                              className="acc-menu-wrap"
                              ref={menuFor === u.userId ? menuRef : undefined}
                            >
                              <button
                                type="button"
                                className="btn btn-ghost btn-icon"
                                aria-label={`Thao tác với ${u.fullName}`}
                                aria-haspopup="menu"
                                aria-expanded={menuFor === u.userId}
                                onClick={() => setMenuFor(menuFor === u.userId ? null : u.userId)}
                              >
                                <MoreHorizontal size={18} />
                              </button>
                              {menuFor === u.userId && (
                                <div className="acc-menu" role="menu">
                                  <button
                                    type="button"
                                    role="menuitem"
                                    onClick={() => (setMenuFor(null), setDetailId(u.userId))}
                                  >
                                    Xem chi tiết / sửa
                                  </button>
                                  {u.isActive ? (
                                    <>
                                      <button
                                        type="button"
                                        role="menuitem"
                                        onClick={() => action('reset', u)}
                                      >
                                        Gửi mật khẩu mới qua email
                                      </button>
                                      {!u.isSelf && (
                                        <>
                                          <hr />
                                          <button
                                            type="button"
                                            role="menuitem"
                                            className="is-danger"
                                            onClick={() => action('lock', u)}
                                          >
                                            Khóa tài khoản
                                          </button>
                                        </>
                                      )}
                                    </>
                                  ) : (
                                    <button
                                      type="button"
                                      role="menuitem"
                                      onClick={() => action('unlock', u)}
                                    >
                                      Mở khóa tài khoản
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
              </tbody>
            </table>
          </div>
        )}

        {data && data.total > 0 && (
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              padding: '12px 16px',
              borderTop: '1px solid var(--c-border)',
              fontSize: 13,
            }}
            className="muted"
          >
            <span>
              Hiển thị {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, data.total)} trong{' '}
              {data.total} tài khoản
            </span>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={page <= 1}
                onClick={() => setParam({ page: String(page - 1) })}
              >
                Trước
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={page >= totalPages}
                onClick={() => setParam({ page: String(page + 1) })}
              >
                Sau
              </button>
            </div>
          </div>
        )}
      </section>

      {adding && (
        <AddAccountDrawer
          onClose={() => setAdding(false)}
          onCreated={result => {
            setAdding(false);
            setDialog({ kind: 'created', result });
            reload();
          }}
        />
      )}
      {detailId && (
        <AccountDetailDrawer
          userId={detailId}
          onClose={() => setDetailId(null)}
          onChanged={reload}
          onAction={(kind, user) => {
            setDetailId(null);
            action(kind, user);
          }}
        />
      )}
      {dialog?.kind === 'created' && (
        <CreatedDialog result={dialog.result} onClose={() => setDialog(null)} />
      )}
      {dialog?.kind === 'reset' && (
        <ResetPasswordDialog
          user={dialog.user}
          onClose={() => setDialog(null)}
          onDone={(text, ok) => {
            setDialog(null);
            setFlash({ tone: ok ? 'success' : 'warning', text });
            reload();
          }}
        />
      )}
      {dialog?.kind === 'lock' && (
        <LockDialog
          user={dialog.user}
          onClose={() => setDialog(null)}
          onDone={text => {
            setDialog(null);
            setFlash({ tone: 'success', text });
            reload();
          }}
        />
      )}
    </div>
  );
}
