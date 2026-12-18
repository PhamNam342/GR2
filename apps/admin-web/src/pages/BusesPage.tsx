import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Bus,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  ImagePlus,
  Images,
  Loader2,
  Phone,
  RefreshCw,
  Search,
  SearchX,
  Trash2,
  Upload,
  UserRound,
  X,
} from 'lucide-react';
import type { BusListItem, BusListResponse } from '@tour/shared';
import { Chip, EmptyState, Notice, PageHeader, StatCard, type Tone } from '../components/ui';
import { ApiError } from '../lib/api';
import {
  checkImageFile,
  formatPlate,
  imageVariant,
  listBuses,
  removeBusImage,
  uploadBusImage,
} from '../features/buses/api';
import { formatPhone } from '../features/create-trip/format';
import '../features/trip-detail/trip-detail.css';
import '../features/buses/buses.css';

type TripRef = BusListItem['trips'][number];
type TripStatus = TripRef['status'];
type Filter = 'ACTIVE' | 'DONE' | 'ALL';

const TRIP_STATUS: Record<TripStatus, { label: string; tone: Tone | 'info' }> = {
  DRAFT: { label: 'Nháp', tone: 'neutral' },
  READY: { label: 'Sắp diễn ra', tone: 'info' },
  IN_PROGRESS: { label: 'Đang chạy', tone: 'success' },
  COMPLETED: { label: 'Đã xong', tone: 'brand' },
  CANCELLED: { label: 'Đã hủy', tone: 'danger' },
};

/** Thứ tự nhóm: đang chạy → sắp diễn ra (gần nhất trước) → đã xong (mới nhất trước) → nháp */
const STATUS_ORDER: Record<TripStatus, number> = {
  IN_PROGRESS: 0,
  READY: 1,
  COMPLETED: 2,
  CANCELLED: 3,
  DRAFT: 4,
};

const isActive = (s: TripStatus) => s === 'READY' || s === 'IN_PROGRESS';
const inFilter = (s: TripStatus, f: Filter) =>
  f === 'ALL' || (f === 'ACTIVE' ? isActive(s) : s === 'COMPLETED' || s === 'CANCELLED');

interface Row {
  bus: BusListItem;
  /** null = xe chưa thuộc Trip nào */
  trip: TripRef | null;
}

interface Group {
  key: string;
  trip: TripRef | null;
  rows: Row[];
}

function vnDate(value: string | null): string {
  if (!value) return '';
  const [y, m, d] = value.split('-');
  return `${d}/${m}/${y}`;
}

const tripDates = (t: TripRef) =>
  t.startDate
    ? t.endDate && t.endDate !== t.startDate
      ? `${vnDate(t.startDate)} – ${vnDate(t.endDate)}`
      : vnDate(t.startDate)
    : 'Chưa đặt ngày';

const errorText = (err: unknown) =>
  err instanceof ApiError
    ? err.status === 413
      ? 'Ảnh quá 5 MB'
      : err.message
    : 'Không kết nối được máy chủ';

/** Gom xe theo Trip (một xe có thể thuộc nhiều Trip → xuất hiện ở mỗi Trip) */
function groupByTrip(items: BusListItem[]): Group[] {
  const groups = new Map<string, Group>();
  const unused: Row[] = [];
  for (const bus of items) {
    if (bus.trips.length === 0) unused.push({ bus, trip: null });
    for (const trip of bus.trips) {
      const g = groups.get(trip.tripId) ?? { key: trip.tripId, trip, rows: [] };
      g.rows.push({ bus, trip });
      groups.set(trip.tripId, g);
    }
  }
  const sorted = [...groups.values()].sort((a, b) => {
    const ta = a.trip as TripRef;
    const tb = b.trip as TripRef;
    const byStatus = STATUS_ORDER[ta.status] - STATUS_ORDER[tb.status];
    if (byStatus) return byStatus;
    const da = ta.startDate ?? '9999';
    const db = tb.startDate ?? '9999';
    return ta.status === 'COMPLETED' || ta.status === 'CANCELLED'
      ? db.localeCompare(da)
      : da.localeCompare(db);
  });
  sorted.forEach(g => g.rows.sort((a, b) => a.trip!.busCode.localeCompare(b.trip!.busCode)));
  if (unused.length) sorted.push({ key: 'unused', trip: null, rows: unused });
  return sorted;
}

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

function BusRow({
  row,
  focused,
  onChange,
  onPreview,
}: {
  row: Row;
  focused: boolean;
  onChange: (bus: BusListItem) => void;
  onPreview: () => void;
}) {
  const { bus, trip } = row;
  const input = useRef<HTMLInputElement>(null);
  const ref = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState<'upload' | 'remove' | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);

  useEffect(() => {
    if (focused) ref.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [focused]);

  async function upload(file: File | undefined) {
    if (!file || busy) return;
    const invalid = checkImageFile(file);
    if (invalid) return setProblem(invalid);
    setBusy('upload');
    setProblem(null);
    try {
      onChange(await uploadBusImage(bus.busId, file));
    } catch (err) {
      setProblem(errorText(err));
    } finally {
      setBusy(null);
      if (input.current) input.current.value = '';
    }
  }

  async function remove() {
    setBusy('remove');
    setProblem(null);
    try {
      onChange(await removeBusImage(bus.busId));
      setConfirmRemove(false);
    } catch (err) {
      setProblem(errorText(err));
    } finally {
      setBusy(null);
    }
  }

  const otherTrips = bus.trips.length - (trip ? 1 : 0);

  return (
    <div
      ref={ref}
      className={`bus-row${dragging ? ' is-dragging' : ''}${focused ? ' is-focused' : ''}`}
      onDragOver={e => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={e => {
        e.preventDefault();
        setDragging(false);
        void upload(e.dataTransfer.files[0]);
      }}
    >
      {bus.imageUrl ? (
        <button
          type="button"
          className="bus-row-thumb"
          aria-label={`Xem ảnh xe ${formatPlate(bus.plate)}`}
          onClick={onPreview}
        >
          <img src={imageVariant(bus.imageUrl, 'c_fill,w_144,h_108')} alt="" />
          {busy === 'upload' && <Loader2 size={18} className="bus-spin bus-thumb-busy" />}
        </button>
      ) : (
        <button
          type="button"
          className="bus-row-thumb is-empty"
          aria-label={`Tải ảnh xe ${formatPlate(bus.plate)}`}
          onClick={() => input.current?.click()}
        >
          {busy === 'upload' ? <Loader2 size={18} className="bus-spin" /> : <ImagePlus size={18} />}
        </button>
      )}

      {trip && <span className="bus-code">{trip.busCode}</span>}

      <div className="bus-row-main">
        <div>
          <span className="ui-strong">{formatPlate(bus.plate)}</span>
          <span className="muted"> · {bus.capacity} chỗ</span>
          {otherTrips > 0 && (
            <span className="muted" title={bus.trips.map(t => t.code ?? t.name).join(', ')}>
              {' '}
              · dùng ở {otherTrips} Trip khác
            </span>
          )}
        </div>
        <div className="bus-row-sub">
          {trip?.driverName || trip?.driverPhone ? (
            <>
              <UserRound size={14} /> Tài xế {trip.driverName ?? '(chưa có tên)'}
              {trip.driverPhone && (
                <a href={`tel:${trip.driverPhone}`} className="link-button">
                  <Phone size={13} /> {formatPhone(trip.driverPhone)}
                </a>
              )}
            </>
          ) : trip ? (
            <span className="muted">Chưa có thông tin tài xế</span>
          ) : null}
          {!bus.imageUrl && <span className="text-warning">· chưa có ảnh</span>}
        </div>
        {problem && <div className="text-danger bus-row-error">{problem}</div>}
      </div>

      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        hidden
        onChange={e => void upload(e.target.files?.[0])}
      />
      <div className="bus-row-actions">
        {confirmRemove ? (
          <>
            <span className="muted">Xóa ảnh khỏi mọi Trip?</span>
            <button
              type="button"
              className="btn btn-danger btn-sm"
              disabled={Boolean(busy)}
              onClick={() => void remove()}
            >
              {busy === 'remove' && <Loader2 size={16} className="bus-spin" />} Xóa
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={Boolean(busy)}
              onClick={() => setConfirmRemove(false)}
            >
              Hủy
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={Boolean(busy)}
              onClick={() => input.current?.click()}
            >
              {busy === 'upload' ? (
                <Loader2 size={16} className="bus-spin" />
              ) : bus.imageUrl ? (
                <RefreshCw size={16} />
              ) : (
                <Upload size={16} />
              )}
              {bus.imageUrl ? 'Đổi ảnh' : 'Tải ảnh'}
            </button>
            {bus.imageUrl && (
              <button
                type="button"
                className="btn btn-ghost btn-icon btn-sm"
                aria-label={`Xóa ảnh xe ${formatPlate(bus.plate)}`}
                disabled={Boolean(busy)}
                onClick={() => setConfirmRemove(true)}
              >
                <Trash2 size={16} />
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
