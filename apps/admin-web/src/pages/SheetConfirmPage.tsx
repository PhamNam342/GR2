import { useMemo, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Bus,
  CalendarClock,
  ExternalLink,
  FileSpreadsheet,
  Loader2,
  RefreshCw,
  UserCheck,
  Users,
} from 'lucide-react';
import type { SheetGuide, SheetIssue } from '@tour/shared';
import { Card, Chip, Notice, PageHeader, StatCard } from '../components/ui';
import { ApiError } from '../lib/api';
import { previewSheet } from '../features/create-trip/api';
import { formatDateTime, formatPhone, shortSheetUrl } from '../features/create-trip/format';
import IssueList from '../features/create-trip/IssueList';
import { issueCells, severityByRow, TAB_LABELS, tabKeyOf } from '../features/create-trip/issues';
import type { TabKey } from '../features/create-trip/issues';
import SheetGrid from '../features/create-trip/SheetGrid';
import type { GridColumn } from '../features/create-trip/SheetGrid';
import Stepper from '../features/create-trip/Stepper';
import { useCreateTripWizard } from '../features/create-trip/wizard-context';
import '../features/create-trip/wizard.css';

const ACCOUNT_LABEL: Record<SheetGuide['account'], string> = {
  EXISTING: 'Đã có tài khoản',
  WILL_CREATE: 'Tạo tài khoản mới',
  INACTIVE: 'Đang bị khóa',
  ADMIN: 'Là Admin',
  UNKNOWN: '—',
};

/** Bước 2a – Xác nhận dữ liệu đọc từ Google Sheet (chỉ xem, chưa ghi database) */
export default function SheetConfirmPage() {
  const navigate = useNavigate();
  const { state, setPreview } = useCreateTripWizard();
  const { preview, trip } = state;

  const [activeTab, setActiveTab] = useState<TabKey>('passengers');
  const [highlight, setHighlight] = useState<number | null>(null);
  const [onlyIssues, setOnlyIssues] = useState(false);
  const [rereading, setRereading] = useState(false);
  const [rereadError, setRereadError] = useState<string | null>(null);

  const issues = useMemo(() => preview?.issues ?? [], [preview]);
  const rowSeverity = useMemo(() => severityByRow(issues), [issues]);
  const cellSeverity = useMemo(() => issueCells(issues), [issues]);

  // Ma trận Phân công: một dòng / xe, mỗi cột một Round
  const assignmentRows = useMemo(() => {
    if (!preview) return [];
    const byRow = new Map<
      number,
      { row: number; busCode: string; cells: Record<number, string> }
    >();
    for (const a of preview.data.assignments) {
      const entry = byRow.get(a.row) ?? { row: a.row, busCode: a.busCode, cells: {} };
      entry.cells[a.roundOrder] = a.guideEmail;
      byRow.set(a.row, entry);
    }
    return [...byRow.values()].sort((a, b) => a.row - b.row);
  }, [preview]);

  if (!preview) return <Navigate to="/trips/create" replace />;

  const { data, summary, sheet } = preview;
  const hasErrors = summary.errors > 0;

  function selectIssue(issue: SheetIssue) {
    const key = tabKeyOf(issue.tab);
    if (key) setActiveTab(key);
    setOnlyIssues(false);
    setHighlight(issue.row ?? null);
  }

  async function reread() {
    setRereading(true);
    setRereadError(null);
    try {
      const next = await previewSheet({
        sheetUrl: trip.sheetUrl,
        startDate: trip.startDate || undefined,
        endDate: trip.endDate || undefined,
      });
      setPreview(next);
      setHighlight(null);
    } catch (err) {
      setRereadError(err instanceof ApiError ? err.message : 'Không kết nối được máy chủ');
    } finally {
      setRereading(false);
    }
  }

  const tabCounts: Record<TabKey, number> = {
    passengers: data.passengers.length,
    buses: data.buses.length,
    rounds: data.rounds.length,
    guides: data.guides.length,
    assignments: assignmentRows.length,
  };

  const tabIssues = (key: TabKey) => issues.filter(i => i.tab === TAB_LABELS[key] && i.row);

  const gridProps = {
    rowSeverity,
    cellSeverity,
    highlightRow: highlight,
    onlyIssues,
  };

  const passengerColumns: GridColumn<(typeof data.passengers)[number]>[] = [
    { label: 'Mã', render: p => p.code || <em className="muted">(trống)</em>, width: '80px' },
    { label: 'Họ tên', render: p => p.fullName || <em className="muted">(trống)</em> },
    {
      label: 'Số điện thoại',
      render: p =>
        p.phone ? (
          formatPhone(p.phone)
        ) : p.phoneRaw ? (
          p.phoneRaw
        ) : (
          <em className="muted">(trống)</em>
        ),
    },
    { label: 'Xe dự kiến', render: p => p.busCode ?? '—' },
    { label: 'Ghi chú', render: p => p.note ?? '—' },
    {
      label: 'Tham gia',
      render: p => (
        <span className={p.joining ? 'bool-true' : 'bool-false'}>
          {p.joining ? 'TRUE' : 'FALSE'}
        </span>
      ),
      align: 'right',
    },
  ];

  const busColumns: GridColumn<(typeof data.buses)[number]>[] = [
    { label: 'Mã xe', render: b => b.code || <em className="muted">(trống)</em>, width: '90px' },
    { label: 'Biển số', render: b => b.plate ?? '—' },
    {
      label: 'Sức chứa',
      render: b => {
        const joining = data.passengers.filter(p => p.joining && p.busCode === b.code).length;
        return b.capacity ? `${joining} / ${b.capacity}` : `${joining} / —`;
      },
      align: 'right',
    },
    {
      label: 'Tài xế',
      render: b =>
        b.driverName || b.driverPhone || b.driverPhoneRaw ? (
          <>
            {b.driverName ?? '—'}
            {(b.driverPhone || b.driverPhoneRaw) && (
              <span className={b.driverPhoneRaw ? 'text-warning' : 'muted'}>
                {' · '}
                {b.driverPhone ? formatPhone(b.driverPhone) : b.driverPhoneRaw}
              </span>
            )}
          </>
        ) : (
          '—'
        ),
    },
    { label: 'Ghi chú', render: b => b.note ?? '—' },
  ];

  const roundColumns: GridColumn<(typeof data.rounds)[number]>[] = [
    { label: 'Thứ tự', render: r => r.order, width: '70px' },
    { label: 'Tên', render: r => r.name },
    {
      label: 'Thời gian',
      render: r =>
        r.startAt
          ? formatDateTime(r.startAt)
          : (r.startAtRaw ?? <em className="muted">(trống)</em>),
    },
    { label: 'Ghi chú', render: r => r.note ?? '—' },
  ];

  const guideColumns: GridColumn<(typeof data.guides)[number]>[] = [
    { label: 'Email', render: g => g.email || <em className="muted">(trống)</em> },
    { label: 'Họ tên', render: g => g.fullName || <em className="muted">(trống)</em> },
    { label: 'Số điện thoại', render: g => formatPhone(g.phone) || '—' },
    {
      label: 'Tài khoản',
      render: g => (
        <span className={`account-chip account-${g.account.toLowerCase()}`}>
          {ACCOUNT_LABEL[g.account]}
        </span>
      ),
    },
  ];

  const assignmentColumns: GridColumn<(typeof assignmentRows)[number]>[] = [
    { label: 'Xe', render: a => <b>{a.busCode}</b>, width: '90px' },
    ...data.rounds.map(r => ({
      label: String(r.order),
      render: (a: (typeof assignmentRows)[number]) => {
        const email = a.cells[r.order];
        if (!email) return <em className="muted">—</em>;
        const guide = data.guides.find(g => g.email === email);
        return guide ? (
          <span title={email}>{guide.fullName}</span>
        ) : (
          <span title="Không có trong tab Guide">{email}</span>
        );
      },
    })),
  ];

  return (
    <div className="ui-page">
      <PageHeader
        title="Xác nhận dữ liệu từ Google Sheet"
        subtitle="Kiểm tra toàn bộ nội dung bên dưới trước khi nhập vào Trip. Chưa có gì được ghi vào hệ thống."
      />
      <Stepper current={2} />

      <section className="ui-card source-card">
        <span className="source-icon">
          <FileSpreadsheet size={22} />
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="source-title">{sheet.title}</div>
          <div className="source-meta">
            {shortSheetUrl(trip.sheetUrl)} · đọc lúc {formatDateTime(sheet.readAt)}
          </div>
        </div>
        {hasErrors ? (
          <Chip tone="danger">{summary.errors} lỗi</Chip>
        ) : (
          <Chip tone="success">Hợp lệ</Chip>
        )}
        <a
          className="btn btn-secondary btn-sm"
          href={trip.sheetUrl}
          target="_blank"
          rel="noreferrer"
        >
          <ExternalLink size={16} /> Mở Sheet
        </a>
        <button
          type="button"
          className="btn btn-outline btn-sm"
          onClick={reread}
          disabled={rereading}
        >
          {rereading ? <Loader2 size={16} className="spin" /> : <RefreshCw size={16} />} Đọc lại
          Sheet
        </button>
      </section>
      {rereadError && (
        <Notice tone="error" title="Không đọc lại được Sheet">
          {rereadError}
        </Notice>
      )}

      <div className="ui-stat-grid">
        <StatCard
          compact
          icon={Users}
          tone="brand"
          label={`Hành khách · ${summary.joining} tham gia`}
          value={summary.passengers}
        />
        <StatCard compact icon={Bus} tone="brand" label="Xe" value={summary.buses} />
        <StatCard compact icon={CalendarClock} tone="brand" label="Round" value={summary.rounds} />
        <StatCard
          compact
          icon={UserCheck}
          tone="brand"
          label={`Phân công · ${summary.guides} Guide`}
          value={summary.assignments}
        />
      </div>

      {(summary.errors > 0 || summary.warnings > 0) && (
        <Card>
          <IssueList issues={issues} severity="ERROR" onSelect={selectIssue} />
          <IssueList issues={issues} severity="WARNING" onSelect={selectIssue} />
        </Card>
      )}

      <Card
        title="Nội dung Sheet"
        actions={
          <label className="only-issues-toggle">
            <input
              type="checkbox"
              className="checkbox"
              checked={onlyIssues}
              onChange={e => setOnlyIssues(e.target.checked)}
            />
            Chỉ hiện dòng có vấn đề
          </label>
        }
      >
        <div className="sheet-tabs" role="tablist">
          {(Object.keys(TAB_LABELS) as TabKey[]).map(key => {
            const tabList = tabIssues(key);
            const count = tabList.length;
            const hasError = tabList.some(i => i.severity === 'ERROR');
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={activeTab === key}
                className={`sheet-tab ${activeTab === key ? 'sheet-tab-active' : ''}`}
                onClick={() => {
                  setActiveTab(key);
                  setHighlight(null);
                }}
              >
                {TAB_LABELS[key]} · {tabCounts[key]}
                {count > 0 && (
                  <span className={`sheet-tab-badge ${hasError ? 'sheet-tab-badge-error' : ''}`}>
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {activeTab === 'passengers' && (
          <SheetGrid
            tab={TAB_LABELS.passengers}
            rows={data.passengers}
            columns={passengerColumns}
            {...gridProps}
          />
        )}
        {activeTab === 'buses' && (
          <SheetGrid tab={TAB_LABELS.buses} rows={data.buses} columns={busColumns} {...gridProps} />
        )}
        {activeTab === 'rounds' && (
          <SheetGrid
            tab={TAB_LABELS.rounds}
            rows={data.rounds}
            columns={roundColumns}
            {...gridProps}
          />
        )}
        {activeTab === 'guides' && (
          <SheetGrid
            tab={TAB_LABELS.guides}
            rows={data.guides}
            columns={guideColumns}
            {...gridProps}
          />
        )}
        {activeTab === 'assignments' && (
          <SheetGrid
            tab={TAB_LABELS.assignments}
            rows={assignmentRows}
            columns={assignmentColumns}
            emptyText="Chưa có phân công nào"
            {...gridProps}
          />
        )}
      </Card>

      <div className="wizard-footer">
        <button type="button" className="btn btn-ghost" onClick={() => navigate('/trips/create')}>
          Quay lại
        </button>
        <span className="wizard-footer-spacer" />
        {hasErrors && (
          <span className="wizard-footer-note">
            <AlertCircle size={16} /> Còn {summary.errors} lỗi – sửa trên Google Sheet rồi bấm Đọc
            lại Sheet
          </span>
        )}
        <button
          type="button"
          className="btn btn-primary"
          disabled={hasErrors}
          onClick={() => navigate('/trips/create/review')}
        >
          Tiếp tục: Xem lại
        </button>
      </div>
    </div>
  );
}
