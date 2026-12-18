import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeftRight,
  CheckCircle2,
  CircleDashed,
  Clock,
  ExternalLink,
  Loader2,
  Lock,
  Play,
  RefreshCw,
  Search,
  Square,
  UserX,
  Wifi,
  WifiOff,
  XCircle,
} from 'lucide-react';
import type {
  AttendanceEventMessage,
  AttendanceStatus,
  RoundSnapshotResponse,
  RoundStatusMessage,
  TripDetailResponse,
} from '@tour/shared';
import { Chip, EmptyState, Notice, PageHeader, StatCard, type Tone } from '../components/ui';
import { initials } from '../components/ui/initials';
import { ApiError } from '../lib/api';
import { useMqtt } from '../lib/realtime';
import {
  closeRound,
  getRoundSnapshot,
  getTripDetail,
  openRound,
} from '../features/trip-detail/api';
import '../features/trip-detail/trip-detail.css';
import '../features/buses/buses.css';
import { imageVariant } from '../features/buses/api';
import { formatPhone } from '../features/create-trip/format';

type Round = TripDetailResponse['rounds'][number];
type Passenger = RoundSnapshotResponse['passengers'][number];

const STATUS: Record<AttendanceStatus, { label: string; tone: Tone | 'info' }> = {
  PRESENT: { label: 'Có mặt', tone: 'success' },
  ABSENT: { label: 'Vắng', tone: 'danger' },
  UNMARKED: { label: 'Chưa điểm danh', tone: 'neutral' },
  EXCUSED: { label: 'Không tham gia', tone: 'warning' },
};

const ROUND_STATUS: Record<Round['status'], { label: string; tone: Tone | 'info' }> = {
  DRAFT: { label: 'Chưa mở', tone: 'neutral' },
  OPENED: { label: 'Đang mở', tone: 'success' },
  CLOSED: { label: 'Đã đóng', tone: 'brand' },
};

const TRIP_STATUS: Record<TripDetailResponse['status'], string> = {
  DRAFT: 'Nháp',
  READY: 'Sắp diễn ra',
  IN_PROGRESS: 'Đang chạy',
  COMPLETED: 'Đã hoàn thành',
  CANCELLED: 'Đã hủy',
};

const time = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
        day: '2-digit',
        month: '2-digit',
      })
    : '—';
const vnDate = (d: string | null) => (d ? d.split('-').reverse().join('/') : '—');

interface Confirm {
  title: string;
  body: string;
  confirmLabel: string;
  danger?: boolean;
  run: () => Promise<void>;
}

/** Chi tiết Trip: mở / đóng Round, theo dõi điểm danh trực tiếp (Figma: Admin / Trip / Chi tiết) */
export default function TripDetailPage() {
  const { tripId = '' } = useParams();
  const [trip, setTrip] = useState<TripDetailResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<RoundSnapshotResponse | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [busFilter, setBusFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<AttendanceStatus | 'ALL'>('ALL');
  const [query, setQuery] = useState('');
  const [flash, setFlash] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [busy, setBusy] = useState(false);
  const [highlight, setHighlight] = useState<Record<string, number>>({});
  const lastSeq = useRef(0);
  // Round đang chọn (ref) để bỏ kết quả tải về muộn của Round khác
  const selectedRef = useRef<string | null>(null);
  useEffect(() => {
    selectedRef.current = selected;
  }, [selected]);
  const openRoundRef = useRef<string | null>(null);

  const applyTrip = useCallback((detail: TripDetailResponse) => {
    openRoundRef.current = detail.rounds.find(r => r.status === 'OPENED')?.roundId ?? null;
    setTrip(detail);
    setError(null);
    setSelected(
      prev =>
        prev ??
        detail.rounds.find(r => r.status === 'OPENED')?.roundId ??
        detail.rounds.find(r => r.status === 'DRAFT')?.roundId ??
        detail.rounds.at(-1)?.roundId ??
        null,
    );
  }, []);

  const loadTrip = useCallback(
    () =>
      getTripDetail(tripId)
        .then(applyTrip)
        .catch(err =>
          setError(err instanceof ApiError ? err.message : 'Không kết nối được máy chủ'),
        ),
    [tripId, applyTrip],
  );

  const loadSnapshot = useCallback(
    (roundId: string) =>
      getRoundSnapshot(roundId)
        .then(snap => {
          // Đã chuyển sang Round khác trong lúc chờ → bỏ, tránh ghi đè danh sách Round mới
          if (snap.roundId !== selectedRef.current) return;
          lastSeq.current = snap.lastSeq;
          setSnapshot(snap);
        })
        .catch(err =>
          setFlash({
            tone: 'error',
            text: err instanceof ApiError ? err.message : 'Không tải được điểm danh',
          }),
        )
        .finally(() => setRefreshing(false)),
    [],
  );

  useEffect(() => {
    void getTripDetail(tripId)
      .then(applyTrip)
      .catch(err => setError(err instanceof ApiError ? err.message : 'Không kết nối được máy chủ'));
  }, [tripId, applyTrip]);

  useEffect(() => {
    if (selected) void loadSnapshot(selected);
  }, [selected, loadSnapshot]);

  // Realtime: Event điểm danh + mở / đóng Round của cả Trip
  const realtime = useMqtt(
    tripId ? [`tour/${tripId}/round/+/events`, `tour/${tripId}/round/+/status`] : [],
    (topic, body) => {
      if (topic.endsWith('/status')) {
        const msg = body as RoundStatusMessage;
        // Đang xem Round vừa mở trước đó (hoặc chưa chọn) mà có Round khác mở → theo Round mới
        if (
          msg.type === 'ROUND_OPENED' &&
          msg.roundId !== selectedRef.current &&
          (selectedRef.current === null || selectedRef.current === openRoundRef.current)
        ) {
          selectedRef.current = msg.roundId;
          setSelected(msg.roundId);
        } else if (msg.roundId === selectedRef.current) {
          void loadSnapshot(msg.roundId);
        }
        void loadTrip();
        return;
      }
      const ev = body as AttendanceEventMessage;
      if (ev.roundId !== selectedRef.current || !ev.state || ev.result === 'REJECTED') return;
      // Bỏ lỡ Event (mất kết nối) → tải lại toàn bộ
      if (ev.roundSeq > lastSeq.current + 1) {
        void loadSnapshot(ev.roundId);
        return;
      }
      lastSeq.current = Math.max(lastSeq.current, ev.roundSeq);
      const state = ev.state;
      setSnapshot(prev => {
        if (!prev) return prev;
        const passengers = prev.passengers.map(p =>
          p.tripPassengerId === state.tripPassengerId && state.version >= p.version
            ? { ...p, ...state }
            : p,
        );
        return { ...prev, lastSeq: lastSeq.current, passengers, counts: countOf(passengers) };
      });
      if (ev.result === 'APPLIED') {
        setHighlight(h => ({ ...h, [state.tripPassengerId]: Date.now() }));
      }
    },
  );

  const round = trip?.rounds.find(r => r.roundId === selected) ?? null;
  const openRoundOf = trip?.rounds.find(r => r.status === 'OPENED') ?? null;
  const busById = useMemo(() => new Map(trip?.buses.map(b => [b.tripBusId, b]) ?? []), [trip]);
  const guideName = useMemo(() => {
    const m = new Map<string, string>();
    trip?.rounds.forEach(r => r.guides.forEach(g => m.set(g.guideId, g.fullName)));
    return m;
  }, [trip]);

  // Đang tải khi snapshot hiện có chưa phải của Round đang chọn
  const snapLoading = refreshing || (selected !== null && snapshot?.roundId !== selected);
  const passengers = snapshot?.roundId === selected ? (snapshot?.passengers ?? []) : [];
  const visible = passengers.filter(p => {
    if (busFilter !== 'ALL' && p.assignedTripBusId !== busFilter) return false;
    if (statusFilter !== 'ALL' && p.status !== statusFilter) return false;
    const q = query.trim().toLowerCase();
    return (
      !q ||
      p.fullName.toLowerCase().includes(q) ||
      p.passengerCode.toLowerCase().includes(q) ||
      (p.phone ?? '').includes(q)
    );
  });
  const counts = countOf(passengers);
  const needed = passengers.length - counts.EXCUSED;
  const done = counts.PRESENT + counts.ABSENT;

  function askOpen(r: Round) {
    const other = openRoundOf && openRoundOf.roundId !== r.roundId ? openRoundOf : null;
    setConfirm({
      title: `Mở ${r.title}?`,
      body: other
        ? `${other.title} đang mở. Hệ thống sẽ đóng ${other.title} trước (khách chưa điểm danh thành Vắng) rồi mở ${r.title}.`
        : `Round dự kiến tự mở lúc ${time(r.scheduledAt)}. Mở sớm thì Guide điểm danh được ngay.`,
      confirmLabel: other ? `Đóng ${other.title} và mở` : 'Mở Round',
      run: async () => {
        await openRound(r.roundId, Boolean(other));
        setFlash({ tone: 'success', text: `Đã mở ${r.title}` });
        selectedRef.current = r.roundId;
        setSelected(r.roundId);
      },
    });
  }

  function askClose(r: Round) {
    const left = r.roundId === selected ? counts.UNMARKED : null;
    setConfirm({
      title: `Đóng ${r.title}?`,
      body:
        left === null
          ? 'Khách chưa điểm danh sẽ được ghi là Vắng. Round đã đóng không mở lại được.'
          : left > 0
            ? `Còn ${left} khách chưa điểm danh – sẽ được ghi là Vắng. Round đã đóng không mở lại được.`
            : 'Tất cả khách đã được điểm danh. Round đã đóng không mở lại được.',
      confirmLabel: 'Đóng Round',
      danger: true,
      run: async () => {
        const res = await closeRound(r.roundId);
        setFlash({
          tone: 'success',
          text: `Đã đóng ${r.title}${res.autoAbsent ? ` – ${res.autoAbsent} khách được ghi Vắng` : ''}`,
        });
      },
    });
  }

  async function runConfirm() {
    if (!confirm) return;
    setBusy(true);
    try {
      await confirm.run();
      setConfirm(null);
      await loadTrip();
      if (selectedRef.current) await loadSnapshot(selectedRef.current);
    } catch (err) {
      setFlash({
        tone: 'error',
        text: err instanceof ApiError ? err.message : 'Không kết nối được máy chủ',
      });
      setConfirm(null);
    } finally {
      setBusy(false);
    }
  }

  if (error) {
    return (
      <div className="ui-page">
        <Notice tone="error" title="Không mở được Trip">
          {error} · <Link to="/trips">Về danh sách Trip</Link>
        </Notice>
      </div>
    );
  }
  if (!trip) {
    return (
      <div className="ui-page">
        <div className="ui-skeleton" style={{ width: 320, height: 32 }} />
        <div className="ui-skeleton" style={{ height: 120 }} />
        <div className="ui-skeleton" style={{ height: 320 }} />
      </div>
    );
  }

  return (
    <div className="ui-page">
      <PageHeader
        showTitle
        title={trip.name}
        subtitle={
          <>
            {trip.code} · {vnDate(trip.startDate)} – {vnDate(trip.endDate)} · {trip.joining}/
            {trip.passengers} khách tham gia · {trip.buses.length} xe · {TRIP_STATUS[trip.status]}
          </>
        }
        actions={
          <div className="td-head-actions">
            <span className={`td-live td-live-${realtime}`}>
              {realtime === 'online' ? <Wifi size={14} /> : <WifiOff size={14} />}
              {realtime === 'online'
                ? 'Trực tiếp'
                : realtime === 'connecting'
                  ? 'Đang kết nối…'
                  : 'Mất kết nối realtime'}
            </span>
            {trip.sheetUrl && (
              <a
                className="btn btn-secondary"
                href={trip.sheetUrl}
                target="_blank"
                rel="noreferrer"
              >
                <ExternalLink size={16} /> Mở Sheet
              </a>
            )}
          </div>
        }
      />

      {flash && (
        <Notice
          tone={flash.tone}
          title={flash.text}
          action={
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setFlash(null)}>
              Ẩn
            </button>
          }
        />
      )}

      <div className="td-rounds" role="tablist" aria-label="Các Round">
        {trip.rounds.map(r => {
          const st = ROUND_STATUS[r.status];
          return (
            <div
              key={r.roundId}
              role="tab"
              tabIndex={0}
              aria-selected={r.roundId === selected}
              className={`td-round ${r.roundId === selected ? 'is-selected' : ''} is-${r.status.toLowerCase()}`}
              onClick={() => setSelected(r.roundId)}
              onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && setSelected(r.roundId)}
            >
              <div className="td-round-top">
                <span className="td-round-no">Round {r.roundNo}</span>
                <Chip tone={st.tone}>{st.label}</Chip>
              </div>
              <div className="td-round-title">{r.title}</div>
              <div className="td-round-time">
                <Clock size={13} />
                {r.status === 'DRAFT'
                  ? `Tự mở ${time(r.scheduledAt)}`
                  : r.status === 'OPENED'
                    ? `Mở lúc ${time(r.openedAt)}`
                    : `Đóng lúc ${time(r.closedAt)}`}
              </div>
              <div className="td-round-actions" onClick={e => e.stopPropagation()}>
                {r.status === 'DRAFT' && (
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => askOpen(r)}
                  >
                    <Play size={14} /> Mở sớm
                  </button>
                )}
                {r.status === 'OPENED' && (
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => askClose(r)}
                  >
                    <Square size={13} /> Đóng Round
                  </button>
                )}
                {r.status === 'CLOSED' && (
                  <span className="td-round-locked">
                    <Lock size={13} /> Đã lưu kết quả
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {round && (
        <>
          <div className="ui-stat-grid td-stats">
            <StatCard
              compact
              icon={CheckCircle2}
              tone="success"
              label={`Có mặt${needed ? ` · ${Math.round((counts.PRESENT / needed) * 100)}%` : ''}`}
              value={counts.PRESENT}
            />
            <StatCard compact icon={XCircle} tone="danger" label="Vắng" value={counts.ABSENT} />
            <StatCard
              compact
              icon={CircleDashed}
              tone="neutral"
              label="Chưa điểm danh"
              value={counts.UNMARKED}
            />
            <StatCard
              compact
              icon={UserX}
              tone="warning"
              label="Không tham gia"
              value={counts.EXCUSED}
            />
          </div>
          <div className="td-progress" aria-label={`Hoàn thành ${done}/${needed}`}>
            <span
              className="td-progress-present"
              style={{ width: `${needed ? (counts.PRESENT / needed) * 100 : 0}%` }}
            />
            <span
              className="td-progress-absent"
              style={{ width: `${needed ? (counts.ABSENT / needed) * 100 : 0}%` }}
            />
          </div>

          <section className="ui-card ui-card-flush">
            <div className="td-toolbar">
              <div className="ui-segmented" role="group" aria-label="Lọc theo xe">
                <button
                  type="button"
                  aria-pressed={busFilter === 'ALL'}
                  onClick={() => setBusFilter('ALL')}
                >
                  Tất cả xe
                </button>
                {trip.buses.map(b => {
                  const list = passengers.filter(p => p.assignedTripBusId === b.tripBusId);
                  const marked = list.filter(
                    p => p.status === 'PRESENT' || p.status === 'ABSENT',
                  ).length;
                  const need = list.filter(p => p.status !== 'EXCUSED').length;
                  const guide = round.guides.find(g => g.tripBusId === b.tripBusId);
                  return (
                    <button
                      key={b.tripBusId}
                      type="button"
                      aria-pressed={busFilter === b.tripBusId}
                      title={guide ? `Guide: ${guide.fullName}` : 'Chưa có Guide'}
                      onClick={() => setBusFilter(b.tripBusId)}
                    >
                      {b.imageUrl && (
                        <img
                          className="bus-thumb"
                          src={imageVariant(b.imageUrl, 'c_fill,w_48,h_48')}
                          alt=""
                        />
                      )}
                      {b.code}{' '}
                      <span className="muted">
                        {marked}/{need}
                      </span>
                    </button>
                  );
                })}
              </div>
              <select
                className="form-select td-status-select"
                value={statusFilter}
                aria-label="Lọc theo trạng thái"
                onChange={e => setStatusFilter(e.target.value as AttendanceStatus | 'ALL')}
              >
                <option value="ALL">Mọi trạng thái</option>
                {(Object.keys(STATUS) as AttendanceStatus[]).map(s => (
                  <option key={s} value={s}>
                    {STATUS[s].label} ({counts[s]})
                  </option>
                ))}
              </select>
              <div className="td-search">
                <Search size={16} className="muted" />
                <input
                  className="form-input"
                  type="search"
                  value={query}
                  placeholder="Tìm tên, mã, SĐT"
                  aria-label="Tìm hành khách"
                  onChange={e => setQuery(e.target.value)}
                />
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                aria-label="Tải lại"
                onClick={() => {
                  if (!selected) return;
                  setRefreshing(true);
                  void loadSnapshot(selected);
                }}
              >
                {snapLoading ? <Loader2 size={16} className="spin" /> : <RefreshCw size={16} />}
              </button>
            </div>

            {busFilter !== 'ALL' && (
              <div className="td-guide-line">
                {(() => {
                  const g = round.guides.find(x => x.tripBusId === busFilter);
                  return g ? (
                    <>
                      <span className="ui-avatar ui-avatar-sm">{initials(g.fullName)}</span>
                      Guide {round.title}: <strong>{g.fullName}</strong>
                      {g.phone && (
                        <a href={`tel:${g.phone}`} className="link-button">
                          {g.phone}
                        </a>
                      )}
                    </>
                  ) : (
                    <span className="text-warning">Xe này chưa có Guide trong {round.title}</span>
                  );
                })()}
                {(() => {
                  const bus = busById.get(busFilter);
                  return bus ? (
                    <>
                      <span className="muted">·</span>
                      {bus.driverName || bus.driverPhone ? (
                        <span>
                          Tài xế <strong>{bus.driverName ?? '(chưa có tên)'}</strong>
                          {bus.driverPhone && (
                            <>
                              {' '}
                              <a href={`tel:${bus.driverPhone}`} className="link-button">
                                {formatPhone(bus.driverPhone)}
                              </a>
                            </>
                          )}
                        </span>
                      ) : (
                        <span className="muted">Chưa có tài xế</span>
                      )}
                      <Link
                        to={`/buses?bus=${bus.busId}&trip=${tripId}`}
                        className="link-button"
                        style={{ marginLeft: 'auto' }}
                      >
                        {bus.imageUrl ? 'Xem / đổi ảnh xe' : 'Thêm ảnh xe'} {bus.plate}
                      </Link>
                    </>
                  ) : null;
                })()}
              </div>
            )}

            {round.status === 'DRAFT' && (
              <div style={{ padding: '0 20px' }}>
                <Notice tone="info" title="Round chưa mở">
                  Danh sách bên dưới là trạng thái ban đầu. Guide điểm danh được sau khi Round mở
                  (tự mở {time(round.scheduledAt)}).
                </Notice>
              </div>
            )}

            {!snapLoading && visible.length === 0 ? (
              <EmptyState
                icon={Search}
                title="Không có khách phù hợp"
                description="Thử bỏ bộ lọc hoặc tìm theo từ khóa khác."
              />
            ) : (
              <div className="ui-table-wrap" style={{ border: 0, borderRadius: 0 }}>
                <table className="ui-table">
                  <thead>
                    <tr>
                      <th>Hành khách</th>
                      <th>Số điện thoại</th>
                      <th>Xe</th>
                      <th>Trạng thái</th>
                      <th>Cập nhật</th>
                      <th>Ghi chú</th>
                    </tr>
                  </thead>
                  <tbody aria-busy={snapLoading}>
                    {visible.map(p => (
                      // key đổi khi có cập nhật → dòng gắn lại, chạy hiệu ứng nháy một lần
                      <PassengerRow
                        key={`${p.tripPassengerId}-${highlight[p.tripPassengerId] ?? 0}`}
                        p={p}
                        busCode={id => (id ? (busById.get(id)?.code ?? '?') : null)}
                        guideName={id => (id ? (guideName.get(id) ?? 'Admin') : 'Hệ thống')}
                        flash={Boolean(highlight[p.tripPassengerId])}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {confirm && (
        <div
          className="td-modal-backdrop"
          role="presentation"
          onClick={() => !busy && setConfirm(null)}
        >
          <div
            className="td-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="td-modal-title"
            onClick={e => e.stopPropagation()}
          >
            <h2 id="td-modal-title" className="ui-card-title">
              {confirm.title}
            </h2>
            <p className="ui-card-sub">{confirm.body}</p>
            <div className="td-modal-actions">
              <button
                type="button"
                className="btn btn-ghost"
                disabled={busy}
                onClick={() => setConfirm(null)}
              >
                Hủy
              </button>
              <button
                type="button"
                className={`btn ${confirm.danger ? 'btn-danger' : 'btn-primary'}`}
                disabled={busy}
                onClick={() => void runConfirm()}
              >
                {busy && <Loader2 size={16} className="spin" />} {confirm.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function PassengerRow({
  p,
  busCode,
  guideName,
  flash,
}: {
  p: Passenger;
  busCode: (id: string | null) => string | null;
  guideName: (id: string | null) => string;
  flash: boolean;
}) {
  const st = STATUS[p.status];
  const assigned = busCode(p.assignedTripBusId);
  const actual = busCode(p.actualTripBusId);
  const wrongBus = actual && actual !== assigned;
  return (
    <tr className={`${p.status === 'EXCUSED' ? 'row-muted' : ''} ${flash ? 'td-row-flash' : ''}`}>
      <td>
        <div className="ui-strong">{p.fullName}</div>
        <div className="muted">{p.passengerCode}</div>
      </td>
      <td>
        {p.phone ? (
          <a className="td-phone" href={`tel:${p.phone}`}>
            {p.phone}
          </a>
        ) : (
          <span className="muted">—</span>
        )}
      </td>
      <td>
        {assigned ?? <span className="muted">—</span>}
        {wrongBus && (
          <div className="td-wrong-bus">
            <ArrowLeftRight size={12} /> lên {actual}
          </div>
        )}
      </td>
      <td>
        <Chip tone={st.tone}>{st.label}</Chip>
        {p.status === 'EXCUSED' && p.excuseReason && (
          <div className="muted td-reason">{p.excuseReason}</div>
        )}
      </td>
      <td>
        {p.updatedAt ? (
          <>
            <div>{time(p.updatedAt)}</div>
            <div className="muted">{guideName(p.updatedBy)}</div>
          </>
        ) : (
          <span className="muted">—</span>
        )}
      </td>
      <td className="muted">{p.note ?? ''}</td>
    </tr>
  );
}

function countOf(passengers: Passenger[]): Record<AttendanceStatus, number> {
  const c: Record<AttendanceStatus, number> = { UNMARKED: 0, PRESENT: 0, ABSENT: 0, EXCUSED: 0 };
  for (const p of passengers) c[p.status] += 1;
  return c;
}
