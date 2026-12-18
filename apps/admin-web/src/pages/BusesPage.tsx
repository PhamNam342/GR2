import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Bus,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  ImagePlus,
  Images,
  RefreshCw,
  Search,
  SearchX,
  X,
} from 'lucide-react';
import type { BusListItem, BusListResponse } from '@tour/shared';
import { Chip, EmptyState, Notice, PageHeader, StatCard } from '../components/ui';
import { formatPlate, imageVariant, listBuses } from '../features/buses/api';
import {
  type Filter,
  TRIP_STATUS,
  isActive,
  inFilter,
  type Group,
  tripDates,
  errorText,
  groupByTrip,
} from '../features/buses/bus-groups';
import BusRow from '../features/buses/BusRow';
import '../features/trip-detail/trip-detail.css';
import '../features/buses/buses.css';

/** Danh mục xe theo Trip – tải ảnh xe ngay trên từng dòng. Ảnh gắn theo biển số. */
export default function BusesPage() {
  const [params] = useSearchParams();
  const [data, setData] = useState<BusListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Mở từ trang chi tiết Trip (?bus=&trip=): hiện mọi Trip để chắc chắn thấy dòng đó
  const [filter, setFilter] = useState<Filter>(() => (params.get('bus') ? 'ALL' : 'ACTIVE'));
  const [onlyNoImage, setOnlyNoImage] = useState(false);
  const [search, setSearch] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  /** Trip đang mở / thu gọn do người dùng bấm (mặc định: đã xong thì thu gọn) */
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const [preview, setPreview] = useState<BusListItem | null>(null);

  const focusBus = params.get('bus');
  const focusTrip = params.get('trip');

  useEffect(() => {
    let cancelled = false;
    listBuses()
      .then(res => {
        if (cancelled) return;
        setData(res);
        setError(null);
      })
      .catch(err => !cancelled && setError(errorText(err)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const replaceBus = useCallback((bus: BusListItem) => {
    setData(prev => {
      if (!prev) return prev;
      const items = prev.items.map(b => (b.busId === bus.busId ? bus : b));
      return {
        items,
        counts: { ...prev.counts, withImage: items.filter(b => b.imageUrl).length },
      };
    });
  }, []);

  const groups = useMemo(() => groupByTrip(data?.items ?? []), [data]);
  const term = search
    .trim()
    .toLowerCase()
    .replace(/[\s.-]/g, '');

  const visible = groups
    .filter(g => (g.trip ? inFilter(g.trip.status, filter) : filter === 'ALL'))
    .map(g => {
      const tripHit =
        g.trip &&
        (g.trip.name.toLowerCase().includes(search.trim().toLowerCase()) ||
          (g.trip.code ?? '')
            .toLowerCase()
            .replace(/[\s.-]/g, '')
            .includes(term));
      const rows = g.rows.filter(
        r =>
          (!onlyNoImage || !r.bus.imageUrl) &&
          (!term ||
            tripHit ||
            r.bus.plate.toLowerCase().includes(term) ||
            (r.trip?.busCode ?? '').toLowerCase().includes(term) ||
            (r.trip?.driverName ?? '').toLowerCase().includes(search.trim().toLowerCase())),
      );
      return { ...g, rows };
    })
    .filter(g => g.rows.length > 0);

  const isOpen = (g: Group) =>
    toggled[g.key] ??
    (Boolean(term) ||
      onlyNoImage ||
      g.key === focusTrip ||
      !g.trip ||
      !(g.trip.status === 'COMPLETED' || g.trip.status === 'CANCELLED'));

  const counts = data?.counts;
  const tripCount = groups.filter(g => g.trip).length;
  const activeTrips = groups.filter(g => g.trip && isActive(g.trip.status)).length;
  const doneTrips = groups.filter(
    g => g.trip && (g.trip.status === 'COMPLETED' || g.trip.status === 'CANCELLED'),
  ).length;

  return (
    <div className="ui-page">
      <PageHeader
        title="Xe"
        subtitle="Xe theo từng Trip. Ảnh xe gắn theo biển số nên dùng chung cho mọi Trip có xe đó."
      />

      <div className="ui-stat-grid">
        <StatCard icon={Bus} tone="brand" label="Tổng số xe" value={counts?.total ?? '–'} />
        <StatCard
          icon={Images}
          tone="success"
          label="Đã có ảnh"
          value={counts ? `${counts.withImage}/${counts.total}` : '–'}
          caption={counts ? `${counts.total - counts.withImage} xe chưa có ảnh` : undefined}
        />
        <StatCard
          icon={ImagePlus}
          tone="neutral"
          label="Trong Trip sắp / đang chạy"
          value={counts?.inActiveTrips ?? '–'}
          caption="Nên có ảnh để Guide và khách dễ nhận xe"
        />
      </div>

      <section className="ui-card ui-card-flush">
        <div className="ui-card-head" style={{ padding: '16px 20px', flexWrap: 'wrap', gap: 12 }}>
          <div className="ui-segmented" role="group" aria-label="Lọc theo Trip">
            {(
              [
                ['ACTIVE', 'Sắp / đang chạy', activeTrips],
                ['DONE', 'Đã xong', doneTrips],
                ['ALL', 'Tất cả', tripCount],
              ] as const
            ).map(([key, label, n]) => (
              <button
                key={key}
                type="button"
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
              >
                {label}
                {data && <span className="muted"> {n}</span>}
              </button>
            ))}
          </div>
          <label className="bus-check">
            <input
              type="checkbox"
              checked={onlyNoImage}
              onChange={e => setOnlyNoImage(e.target.checked)}
            />
            Chỉ xe chưa có ảnh
          </label>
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
              placeholder="Trip, biển số, BUS01, tài xế"
              aria-label="Tìm xe"
              onChange={e => setSearch(e.target.value)}
            />
          </div>
        </div>

        {error ? (
          <div style={{ padding: 20 }}>
            <Notice
              tone="error"
              title="Không tải được danh sách xe"
              action={
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    setLoading(true);
                    setReloadKey(k => k + 1);
                  }}
                >
                  <RefreshCw size={16} /> Thử lại
                </button>
              }
            >
              {error}
            </Notice>
          </div>
        ) : loading ? (
          <div className="bus-groups" aria-busy="true">
            {[0, 1].map(i => (
              <div key={i} className="bus-group">
                <div className="bus-group-head">
                  <span className="ui-skeleton" style={{ width: 220 }} />
                </div>
                {[0, 1].map(j => (
                  <div key={j} className="bus-row">
                    <span className="bus-row-thumb" />
                    <span className="ui-skeleton" style={{ width: 260 }} />
                  </div>
                ))}
              </div>
            ))}
          </div>
        ) : !counts?.total ? (
          <EmptyState
            icon={Bus}
            tone="brand"
            title="Chưa có xe nào"
            description="Xe được thêm khi bạn tạo Trip (từ Google Sheet hoặc nhập thủ công)."
            actions={
              <Link className="btn btn-primary btn-sm" to="/trips/create">
                Tạo Trip
              </Link>
            }
          />
        ) : visible.length === 0 ? (
          <EmptyState
            icon={SearchX}
            title="Không có xe phù hợp"
            description={
              onlyNoImage && !term
                ? 'Mọi xe trong các Trip này đã có ảnh.'
                : 'Thử từ khóa khác hoặc chọn bộ lọc Tất cả.'
            }
            actions={
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setSearch('');
                  setOnlyNoImage(false);
                  setFilter('ALL');
                }}
              >
                Xóa bộ lọc
              </button>
            }
          />
        ) : (
          <div className="bus-groups">
            {visible.map(g => {
              const full = groups.find(x => x.key === g.key) as Group;
              const withImage = full.rows.filter(r => r.bus.imageUrl).length;
              const open = isOpen(g);
              return (
                <div key={g.key} className="bus-group">
                  <button
                    type="button"
                    className="bus-group-head"
                    aria-expanded={open}
                    onClick={() => setToggled(t => ({ ...t, [g.key]: !open }))}
                  >
                    {open ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
                    <span className="bus-group-title">
                      {g.trip ? (
                        <>
                          <span className="ui-strong">{g.trip.name}</span>
                          <span className="muted">
                            {' '}
                            · {g.trip.code ?? 'Chưa có mã'} · {tripDates(g.trip)}
                          </span>
                        </>
                      ) : (
                        <span className="ui-strong">Xe chưa thuộc Trip nào</span>
                      )}
                    </span>
                    {g.trip && (
                      <Chip tone={TRIP_STATUS[g.trip.status].tone}>
                        {TRIP_STATUS[g.trip.status].label}
                      </Chip>
                    )}
                    <span className="bus-group-progress muted">
                      {withImage}/{full.rows.length} xe có ảnh
                      <span className="bus-bar">
                        <span style={{ width: `${(withImage / full.rows.length) * 100}%` }} />
                      </span>
                    </span>
                  </button>
                  {open && (
                    <>
                      {g.rows.map(r => (
                        <BusRow
                          key={`${g.key}-${r.bus.busId}`}
                          row={r}
                          focused={r.bus.busId === focusBus && (!focusTrip || g.key === focusTrip)}
                          onChange={replaceBus}
                          onPreview={() => setPreview(r.bus)}
                        />
                      ))}
                      {g.trip && g.trip.status !== 'DRAFT' && (
                        <div className="bus-group-foot">
                          <Link to={`/trips/${g.trip.tripId}`} className="link-button">
                            Mở chi tiết Trip <ExternalLink size={14} />
                          </Link>
                        </div>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {preview?.imageUrl && (
        <div
          className="td-modal-backdrop"
          onMouseDown={e => e.target === e.currentTarget && setPreview(null)}
        >
          <div className="td-modal bus-preview" role="dialog" aria-modal="true">
            <div className="bus-modal-head">
              <h2 className="ui-card-title">Xe {formatPlate(preview.plate)}</h2>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                aria-label="Đóng"
                autoFocus
                onClick={() => setPreview(null)}
                onKeyDown={e => e.key === 'Escape' && setPreview(null)}
              >
                <X size={18} />
              </button>
            </div>
            <img
              src={imageVariant(preview.imageUrl, 'c_limit,w_1400')}
              alt={`Ảnh xe ${formatPlate(preview.plate)}`}
            />
          </div>
        </div>
      )}
    </div>
  );
}
