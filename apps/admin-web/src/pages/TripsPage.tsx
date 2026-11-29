import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  FileSpreadsheet,
  Map as MapIcon,
  PencilLine,
  Plus,
  PlayCircle,
  RefreshCw,
  Search,
  SearchX,
} from 'lucide-react';
import type { TripListItem, TripListResponse, TripListStatus } from '@tour/shared';
import { Chip, EmptyState, Notice, PageHeader, StatCard, type Tone } from '../components/ui';
import { ApiError } from '../lib/api';
import { listTrips } from '../features/trips-list/api';
import '../features/create-trip/wizard.css';
import '../features/trip-detail/trip-detail.css';

type Filter = 'ALL' | TripListStatus;

const FILTERS: Array<{ key: Filter; label: string }> = [
  { key: 'ALL', label: 'Tất cả' },
  { key: 'IN_PROGRESS', label: 'Đang chạy' },
  { key: 'READY', label: 'Sắp diễn ra' },
  { key: 'COMPLETED', label: 'Đã hoàn thành' },
  { key: 'DRAFT', label: 'Nháp' },
];

const STATUS: Record<TripListStatus, { label: string; tone: Tone | 'info' }> = {
  DRAFT: { label: 'Nháp', tone: 'neutral' },
  READY: { label: 'Sắp diễn ra', tone: 'info' },
  IN_PROGRESS: { label: 'Đang chạy', tone: 'success' },
  COMPLETED: { label: 'Đã hoàn thành', tone: 'brand' },
  CANCELLED: { label: 'Đã hủy', tone: 'danger' },
};

/** "2026-10-20" → "20/10/2026" */
function vnDate(value: string | null): string {
  if (!value) return '—';
  const [y, m, d] = value.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

function SkeletonRows() {
  return (
    <>
      {Array.from({ length: 5 }, (_, i) => (
        <tr key={i}>
          {[180, 90, 120, 70, 90, 60].map((w, j) => (
            <td key={j}>
              <span className="ui-skeleton" style={{ width: w }} />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

function progressOf(t: TripListItem): string {
  if (t.status === 'DRAFT') return 'Chưa tạo';
  if (t.rounds === 0) return '—';
  if (t.openRound) return `Round ${t.openRound} đang mở`;
  return `${t.roundsClosed}/${t.rounds} Round`;
}

/** Danh sách Trip (Figma: Admin / Trips) – dữ liệu thật từ GET /api/trips */
export default function TripsPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [filter, setFilter] = useState<Filter>('ALL');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [data, setData] = useState<TripListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [flash] = useState<string | null>(
    () => (location.state as { flash?: string } | null)?.flash ?? null,
  );

  // Xóa flash khỏi history để F5 không hiện lại
  useEffect(() => {
    if (flash) navigate(location.pathname, { replace: true, state: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setQuery(search), 300);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    listTrips({ status: filter === 'ALL' ? undefined : filter, q: query })
      .then(res => {
        if (!cancelled) setData(res);
      })
      .catch(err => {
        if (!cancelled)
          setError(err instanceof ApiError ? err.message : 'Không kết nối được máy chủ');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [filter, query, reloadKey]);

  const counts = data?.counts;
  const items = data?.items ?? [];
  const hasAnyTrip = (counts?.ALL ?? 0) > 0;

  return (
    <div className="ui-page">
      <PageHeader
        title="Trips"
        subtitle="Quản lý các chuyến đi và theo dõi điểm danh."
        actions={
          <Link className="btn btn-primary" to="/trips/create">
            <Plus size={16} strokeWidth={2.5} /> Tạo Trip
          </Link>
        }
      />

      {flash && <Notice tone="success" title={flash} />}

      <div className="ui-stat-grid">
        <StatCard
          icon={PlayCircle}
          tone="success"
          label="Đang chạy"
          value={counts?.IN_PROGRESS ?? '–'}
          caption="Đã mở Round đầu tiên, chưa đóng hết Round"
        />
        <StatCard
          icon={CalendarClock}
          tone="brand"
          label="Sắp diễn ra"
          value={counts?.READY ?? '–'}
          caption="Đã tạo xong, chờ tới ngày đi"
        />
        <StatCard
          icon={CheckCircle2}
          tone="neutral"
          label="Đã hoàn thành"
          value={counts?.COMPLETED ?? '–'}
          caption={`${counts?.DRAFT ?? 0} Trip nháp chưa tạo`}
        />
      </div>

      <section className="ui-card ui-card-flush">
        <div className="ui-card-head" style={{ padding: '16px 20px', flexWrap: 'wrap', gap: 12 }}>
          <div className="ui-segmented" role="group" aria-label="Lọc theo trạng thái">
            {FILTERS.map(f => (
              <button
                key={f.key}
                type="button"
                aria-pressed={filter === f.key}
                onClick={() => setFilter(f.key)}
              >
                {f.label}
                {counts && <span className="muted"> {counts[f.key]}</span>}
              </button>
            ))}
          </div>
          <span style={{ flex: 1 }} />
          <div style={{ position: 'relative', width: 280 }}>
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
              placeholder="Tìm theo tên hoặc mã Trip"
              aria-label="Tìm Trip"
              onChange={e => setSearch(e.target.value)}
            />
          </div>
        </div>

        {error ? (
          <div style={{ padding: 20 }}>
            <Notice
              tone="error"
              title="Không tải được danh sách Trip"
              action={
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setReloadKey(k => k + 1)}
                >
                  <RefreshCw size={16} /> Thử lại
                </button>
              }
            >
              {error}
            </Notice>
          </div>
        ) : !loading && items.length === 0 ? (
          hasAnyTrip ? (
            <EmptyState
              icon={SearchX}
              title="Không có Trip phù hợp"
              description="Thử từ khóa khác hoặc chọn bộ lọc Tất cả."
              actions={
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    setSearch('');
                    setFilter('ALL');
                  }}
                >
                  Xóa bộ lọc
                </button>
              }
            />
          ) : (
            <EmptyState
              icon={MapIcon}
              tone="brand"
              title="Chưa có Trip nào"
              description="Tạo Trip đầu tiên từ Google Sheet có sẵn hoặc nhập thủ công ngay trên web."
              actions={
                <Link className="btn btn-primary btn-sm" to="/trips/create">
                  <Plus size={16} /> Tạo Trip
                </Link>
              }
            />
          )
        ) : (
          <div className="ui-table-wrap" style={{ border: 0, borderRadius: 0 }}>
            <table className="ui-table">
              <thead>
                <tr>
                  <th>Trip</th>
                  <th>Trạng thái</th>
                  <th>Thời gian</th>
                  <th>Hành khách</th>
                  <th>Tiến độ</th>
                  <th>Nguồn</th>
                </tr>
              </thead>
              <tbody aria-busy={loading}>
                {loading ? (
                  <SkeletonRows />
                ) : (
                  items.map(t => (
                    <tr
                      key={t.tripId}
                      className={t.status === 'DRAFT' ? '' : 'td-row-link'}
                      tabIndex={t.status === 'DRAFT' ? undefined : 0}
                      onClick={() => t.status !== 'DRAFT' && navigate(`/trips/${t.tripId}`)}
                      onKeyDown={e =>
                        e.key === 'Enter' && t.status !== 'DRAFT' && navigate(`/trips/${t.tripId}`)
                      }
                    >
                      <td>
                        <div className="ui-strong">{t.name}</div>
                        <div className="muted">{t.code ?? 'Chưa có mã'}</div>
                      </td>
                      <td>
                        <Chip tone={STATUS[t.status].tone}>{STATUS[t.status].label}</Chip>
                      </td>
                      <td>
                        {t.startDate ? (
                          `${vnDate(t.startDate)} – ${vnDate(t.endDate)}`
                        ) : (
                          <span className="muted">Chưa đặt</span>
                        )}
                      </td>
                      <td>
                        <span className="ui-strong">{t.joining}</span>
                        <span className="muted">
                          {' '}
                          / {t.passengers} · {t.buses} xe
                        </span>
                      </td>
                      <td>{progressOf(t)}</td>
                      <td>
                        {t.sheetUrl ? (
                          <a
                            className="link-button"
                            href={t.sheetUrl}
                            target="_blank"
                            rel="noreferrer"
                          >
                            <FileSpreadsheet size={14} /> Google Sheet <ExternalLink size={12} />
                          </a>
                        ) : (
                          <span
                            className="muted"
                            style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}
                          >
                            <PencilLine size={14} />{' '}
                            {t.status === 'DRAFT' ? 'Nháp' : 'Chưa có Sheet'}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
