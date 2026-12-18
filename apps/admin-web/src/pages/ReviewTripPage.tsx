import { useMemo, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Bus,
  CalendarClock,
  Check,
  ExternalLink,
  FileSpreadsheet,
  Info,
  Loader2,
  Pencil,
  RefreshCw,
  Users,
  X,
} from 'lucide-react';
import type { CreateTripRequest, CreateTripResponse, SheetIssue } from '@tour/shared';
import { Card, Chip, Notice, PageHeader } from '../components/ui';
import { initials } from '../components/ui/initials';
import { ApiError } from '../lib/api';
import { createTrip, previewSheet } from '../features/create-trip/api';
import { formatDateTime, formatPhone } from '../features/create-trip/format';
import { checkReview } from '../features/create-trip/review-checks';
import CreatedAccountsPanel from '../features/create-trip/CreatedAccountsPanel';
import IssueList from '../features/create-trip/IssueList';
import Stepper from '../features/create-trip/Stepper';
import { useCreateTripWizard, wizardData } from '../features/create-trip/wizard-context';
import '../features/create-trip/wizard.css';

const PAGE_SIZE = 8;

type Flash = { tone: 'error' | 'info' | 'success'; text: string } | null;

/** Bước 3 – Xem lại và tạo Trip (Figma: Admin / Tạo Trip / 3 Xem lại). Chỉ xem; sửa ở bước trước. */
export default function ReviewTripPage() {
  const navigate = useNavigate();
  const { state, setPreview, reset } = useCreateTripWizard();
  const { trip, mode, preview } = state;

  const [showAll, setShowAll] = useState(false);
  const [submitting, setSubmitting] = useState<'DRAFT' | 'READY' | null>(null);
  const [rereading, setRereading] = useState(false);
  const [flash, setFlash] = useState<Flash>(null);
  /** Lỗi server trả về khi tạo Trip (422) – server kiểm tra lại toàn bộ */
  const [serverIssues, setServerIssues] = useState<SheetIssue[]>([]);
  const [created, setCreated] = useState<CreateTripResponse | null>(null);

  const data = useMemo(() => wizardData(state), [state]);
  const check = useMemo(
    () =>
      checkReview(trip, data.passengers, data.buses, data.rounds, data.guides, data.assignments),
    [trip, data],
  );

  if (created) {
    return (
      <CreatedAccountsPanel
        result={created}
        onDone={() => {
          reset();
          navigate('/trips', { state: { flash: `Đã tạo Trip ${created.code ?? ''}` } });
        }}
      />
    );
  }

  if (!trip.name.trim()) return <Navigate to="/trips/create" replace />;
  if (mode === 'sheet') {
    if (!preview) return <Navigate to="/trips/create" replace />;
    if (preview.summary.errors > 0) return <Navigate to="/trips/create/sheet" replace />;
  } else if (data.rounds.length === 0 || data.buses.length === 0) {
    return <Navigate to="/trips/create/manual" replace />;
  }

  const editPath = mode === 'manual' ? '/trips/create/manual' : '/trips/create/sheet';
  const joining = data.passengers.filter(p => p.joining);
  const shown = showAll ? data.passengers : data.passengers.slice(0, PAGE_SIZE);
  const guideName = (email: string) => data.guides.find(g => g.email === email)?.fullName ?? email;
  const assignedCount = data.assignments.length;
  const totalSlots = data.buses.length * data.rounds.length;

  async function rereadSheet() {
    if (
      !window.confirm(
        'Đọc lại từ Sheet sẽ thay toàn bộ dữ liệu đang xem bằng dữ liệu mới nhất. Tiếp tục?',
      )
    )
      return;
    setRereading(true);
    setFlash(null);
    try {
      const next = await previewSheet({
        sheetUrl: trip.sheetUrl,
        startDate: trip.startDate || undefined,
        endDate: trip.endDate || undefined,
      });
      setPreview(next);
      if (next.summary.errors > 0) navigate('/trips/create/sheet');
      else setFlash({ tone: 'success', text: 'Đã đọc lại dữ liệu mới nhất từ Sheet' });
    } catch (err) {
      setFlash({
        tone: 'error',
        text: err instanceof ApiError ? err.message : 'Không kết nối được máy chủ',
      });
    } finally {
      setRereading(false);
    }
  }

  async function submit(status: 'DRAFT' | 'READY') {
    if (status === 'READY' && check.errors.length > 0) {
      setFlash({ tone: 'error', text: 'Còn lỗi ở mục Kiểm tra, sửa xong mới tạo được Trip' });
      return;
    }
    const body: CreateTripRequest = {
      status,
      trip: {
        name: trip.name.trim(),
        code: trip.code.trim(),
        startDate: trip.startDate.trim(),
        endDate: trip.endDate.trim(),
        // Nhập thủ công: không có link → server tự tạo Google Sheet sau khi tạo Trip
        sheetUrl: mode === 'sheet' ? trip.sheetUrl.trim() || null : null,
      },
      ...data,
    };

    setSubmitting(status);
    setFlash(null);
    setServerIssues([]);
    try {
      const result = await createTrip(body, state.idempotencyKey);
      if (status === 'READY') {
        setCreated(result);
        return;
      }
      reset();
      navigate('/trips', { state: { flash: 'Đã lưu nháp Trip' } });
    } catch (err) {
      const issues =
        err instanceof ApiError
          ? (err.body as { issues?: SheetIssue[] } | null)?.issues
          : undefined;
      if (issues && issues.length > 0) setServerIssues(issues);
      else
        setFlash({
          tone: 'error',
          text: err instanceof ApiError ? err.message : 'Không kết nối được máy chủ',
        });
    } finally {
      setSubmitting(null);
    }
  }

  const editButton = (to: string, label = 'Sửa') => (
    <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate(to)}>
      <Pencil size={14} /> {label}
    </button>
  );

  const sheetActions =
    mode === 'sheet' ? (
      <div className="review-card-head-actions">
        <a className="btn btn-ghost btn-sm" href={trip.sheetUrl} target="_blank" rel="noreferrer">
          <ExternalLink size={14} /> Mở Sheet
        </a>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          disabled={rereading}
          onClick={() => void rereadSheet()}
        >
          {rereading ? <Loader2 size={14} className="spin" /> : <RefreshCw size={14} />} Đọc lại
        </button>
      </div>
    ) : (
      editButton(editPath)
    );

  const checks: Array<{ tone: 'ok' | 'warning' | 'error'; title: string; desc?: string }> = [
    {
      tone: joining.length > 0 ? 'ok' : 'error',
      title: `${joining.length} hành khách tham gia`,
      desc:
        data.passengers.length > joining.length
          ? `${data.passengers.length - joining.length} khách không tham gia cả chuyến`
          : undefined,
    },
    ...check.errors.map(t => ({ tone: 'error' as const, title: t })),
    ...check.warnings.map(t => ({ tone: 'warning' as const, title: t })),
  ];

  return (
    <div className="ui-page">
      <PageHeader
        title="Xem lại và tạo Trip"
        subtitle="Kiểm tra lần cuối. Muốn sửa mục nào, bấm Sửa để quay lại bước trước."
      />
      <Stepper current={3} />

      {flash && <Notice tone={flash.tone}>{flash.text}</Notice>}
      {serverIssues.length > 0 && (
        <Card>
          <IssueList issues={serverIssues} severity="ERROR" title="Máy chủ từ chối tạo Trip" />
          <IssueList issues={serverIssues} severity="WARNING" />
        </Card>
      )}

      <div className="review-columns">
        <div className="review-left">
          <Card title="Thông tin Trip" actions={editButton('/trips/create')}>
            <div className="kv-grid">
              <div className="kv">
                <span className="kv-label">Tên Trip</span>
                <span className="kv-value">{trip.name}</span>
              </div>
              <div className="kv">
                <span className="kv-label">Mã Trip</span>
                <span className="kv-value">{trip.code}</span>
              </div>
              <div className="kv">
                <span className="kv-label">Thời gian</span>
                <span className="kv-value">
                  {trip.startDate} – {trip.endDate}
                </span>
              </div>
              <div className="kv">
                <span className="kv-label">Nguồn dữ liệu</span>
                <span className="kv-value">
                  {mode === 'sheet' ? 'Google Sheet' : 'Nhập thủ công'}
                </span>
              </div>
            </div>
          </Card>

          <div className="two-col">
            <Card
              title={`${data.rounds.length} Round`}
              icon={
                <span className="ui-icon-box ui-icon-box-sm">
                  <CalendarClock size={16} />
                </span>
              }
              actions={mode === 'manual' ? editButton(editPath) : undefined}
            >
              <div className="pill-list">
                {data.rounds.map(r => (
                  <div key={r.order} className="pill-row">
                    <Chip tone="brand">{r.order}</Chip>
                    <span className="ui-strong" style={{ flex: 1 }}>
                      {r.name}
                    </span>
                    <span className="muted">{formatDateTime(r.startAt)}</span>
                  </div>
                ))}
              </div>
            </Card>
            <Card
              title={`${data.buses.length} xe`}
              icon={
                <span className="ui-icon-box ui-icon-box-sm">
                  <Bus size={16} />
                </span>
              }
              actions={mode === 'manual' ? editButton(editPath) : undefined}
            >
              <div className="pill-list">
                {data.buses.map(b => {
                  const count = joining.filter(p => p.busCode === b.code).length;
                  const over = b.capacity !== null && count > b.capacity;
                  return (
                    <div key={b.code} className="pill-row">
                      <span className="ui-strong">{b.code}</span>
                      <span className="muted" style={{ flex: 1, minWidth: 0 }}>
                        {b.plate ?? '—'}
                        {b.driverName && ` · ${b.driverName}`}
                        {b.driverPhone && ` · ${formatPhone(b.driverPhone)}`}
                      </span>
                      <span className={over ? 'text-warning' : 'muted'}>
                        {count}
                        {b.capacity !== null && `/${b.capacity}`} khách
                      </span>
                    </div>
                  );
                })}
              </div>
            </Card>
          </div>

          <Card
            title="Guide theo Xe × Round"
            subtitle={`${data.guides.length} Guide · ${assignedCount}/${totalSlots} ô đã giao`}
            actions={sheetActions}
          >
            <div className="ui-table-wrap">
              <table className="ui-table ui-table-compact guide-matrix">
                <thead>
                  <tr>
                    <th>Xe</th>
                    {data.rounds.map(r => (
                      <th key={r.order}>{r.name}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.buses.map(b => (
                    <tr key={b.code}>
                      <td className="ui-strong">{b.code}</td>
                      {data.rounds.map(r => {
                        const email = data.assignments.find(
                          a => a.busCode === b.code && a.roundOrder === r.order,
                        )?.guideEmail;
                        const conflict = check.conflictSlots.has(`${b.code}|${r.order}`);
                        return (
                          <td key={r.order} className={conflict ? 'text-danger' : undefined}>
                            {email ? (
                              <span className="guide-chip">
                                <span className="ui-avatar ui-avatar-sm">
                                  {initials(guideName(email))}
                                </span>
                                {guideName(email)}
                              </span>
                            ) : (
                              <span className="muted">Chưa giao</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {data.guides.some(g => g.account === 'WILL_CREATE') && (
              <p className="form-help">
                Sẽ tạo tài khoản mới:{' '}
                {data.guides
                  .filter(g => g.account === 'WILL_CREATE')
                  .map(g => g.fullName)
                  .join(', ')}
              </p>
            )}
          </Card>

          <Card
            title={`${data.passengers.length} hành khách`}
            subtitle={`${joining.length} tham gia`}
            icon={
              <span className="ui-icon-box ui-icon-box-sm">
                <Users size={16} />
              </span>
            }
            actions={sheetActions}
          >
            <div className="ui-table-wrap">
              <table className="ui-table ui-table-compact">
                <thead>
                  <tr>
                    <th>Mã</th>
                    <th>Họ tên</th>
                    <th>Số điện thoại</th>
                    <th>Xe</th>
                    <th>Ghi chú</th>
                    <th>Tham gia</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map(p => (
                    <tr key={`${p.code}-${p.row}`} className={p.joining ? '' : 'row-muted'}>
                      <td className="muted">{p.code}</td>
                      <td className="ui-strong">{p.fullName}</td>
                      <td>
                        {p.phone ? (
                          formatPhone(p.phone)
                        ) : (
                          <span className="muted">{p.phoneRaw ?? '—'}</span>
                        )}
                      </td>
                      <td>{p.busCode ?? <span className="text-danger">Chưa xếp</span>}</td>
                      <td className="muted">{p.note ?? ''}</td>
                      <td>
                        {p.joining ? (
                          <Check size={16} className="text-success" aria-label="Có" />
                        ) : (
                          <X size={16} className="muted" aria-label="Không" />
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {data.passengers.length > PAGE_SIZE && (
              <button type="button" className="link-button" onClick={() => setShowAll(v => !v)}>
                {showAll ? 'Thu gọn' : `Xem tất cả ${data.passengers.length} hành khách`}
              </button>
            )}
          </Card>
        </div>

        <aside className="review-right">
          <Card
            title="Kiểm tra"
            subtitle={
              check.errors.length > 0 ? `${check.errors.length} lỗi cần sửa` : 'Sẵn sàng tạo Trip'
            }
          >
            <ul className="check-list">
              {checks.map((c, i) => (
                <li key={`${c.title}-${i}`} className="check-item">
                  <span className={`check-dot is-${c.tone}`}>
                    {c.tone === 'ok' ? (
                      <Check size={13} strokeWidth={3} />
                    ) : c.tone === 'warning' ? (
                      <AlertTriangle size={12} />
                    ) : (
                      <X size={13} strokeWidth={3} />
                    )}
                  </span>
                  <span className="check-item-text">
                    <span>{c.title}</span>
                    {c.desc && <span className="muted">{c.desc}</span>}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
          <div className="source-note">
            {mode === 'manual' ? <FileSpreadsheet size={16} /> : <Info size={16} />}
            <span>
              {mode === 'manual'
                ? 'Sau khi tạo Trip, hệ thống sẽ tự tạo một Google Sheet chứa đủ 5 tab từ dữ liệu này và lưu link vào Trip để chỉnh sửa, đồng bộ về sau.'
                : 'Trip sẽ lưu link Google Sheet này để đồng bộ hai chiều với ứng dụng Guide.'}
            </span>
          </div>
        </aside>
      </div>

      <div className="wizard-footer">
        <button type="button" className="btn btn-ghost" onClick={() => navigate(editPath)}>
          Quay lại
        </button>
        <span className="wizard-footer-spacer" />
        <button
          type="button"
          className="btn btn-secondary"
          disabled={submitting !== null}
          onClick={() => void submit('DRAFT')}
        >
          {submitting === 'DRAFT' && <Loader2 size={16} className="spin" />} Lưu nháp
        </button>
        <button
          type="button"
          className="btn btn-primary"
          disabled={submitting !== null || check.errors.length > 0}
          onClick={() => void submit('READY')}
        >
          {submitting === 'READY' ? (
            <>
              <Loader2 size={16} className="spin" />{' '}
              {mode === 'manual' ? 'Đang tạo Trip và Sheet…' : 'Đang tạo Trip…'}
            </>
          ) : (
            'Tạo Trip'
          )}
        </button>
      </div>
    </div>
  );
}
