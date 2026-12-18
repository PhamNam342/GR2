import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ExternalLink, Wifi, WifiOff } from 'lucide-react';
import type {
  AttendanceEventMessage,
  RoundSnapshotResponse,
  RoundStatusMessage,
  TripDetailResponse,
} from '@tour/shared';
import { countByStatus } from '@tour/shared';
import { ConfirmDialog, Notice, PageHeader } from '../components/ui';
import { ApiError } from '../lib/api';
import { formatYmd } from '../lib/format';
import { useMqtt } from '../lib/realtime';
import AttendancePanel from '../features/trip-detail/AttendancePanel';
import AttendanceStats from '../features/trip-detail/AttendanceStats';
import {
  closeRound,
  getRoundSnapshot,
  getTripDetail,
  openRound,
} from '../features/trip-detail/api';
import { TRIP_STATUS, shortDateTime } from '../features/trip-detail/labels';
import RoundTabs from '../features/trip-detail/RoundTabs';
import type { Round } from '../features/trip-detail/types';
import '../features/trip-detail/trip-detail.css';
import '../features/buses/buses.css';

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
        return { ...prev, lastSeq: lastSeq.current, passengers, counts: countByStatus(passengers) };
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
  const counts = countByStatus(passengers);
  const needed = passengers.length - counts.EXCUSED;
  const done = counts.PRESENT + counts.ABSENT;

  function askOpen(r: Round) {
    const other = openRoundOf && openRoundOf.roundId !== r.roundId ? openRoundOf : null;
    setConfirm({
      title: `Mở ${r.title}?`,
      body: other
        ? `${other.title} đang mở. Hệ thống sẽ đóng ${other.title} trước (khách chưa điểm danh thành Vắng) rồi mở ${r.title}.`
        : `Round dự kiến tự mở lúc ${shortDateTime(r.scheduledAt)}. Mở sớm thì Guide điểm danh được ngay.`,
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
            {trip.code} · {formatYmd(trip.startDate)} – {formatYmd(trip.endDate)} · {trip.joining}/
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

      <RoundTabs
        rounds={trip.rounds}
        selected={selected}
        onSelect={setSelected}
        onOpen={askOpen}
        onClose={askClose}
      />

      {round && (
        <>
          <AttendanceStats counts={counts} needed={needed} done={done} />

          <AttendancePanel
            trip={trip}
            tripId={tripId}
            round={round}
            passengers={passengers}
            counts={counts}
            busById={busById}
            guideName={guideName}
            highlight={highlight}
            snapLoading={snapLoading}
            onRefresh={() => {
              if (!selected) return;
              setRefreshing(true);
              void loadSnapshot(selected);
            }}
          />
        </>
      )}

      {confirm && (
        <ConfirmDialog
          title={confirm.title}
          body={confirm.body}
          confirmLabel={confirm.confirmLabel}
          danger={confirm.danger}
          busy={busy}
          onCancel={() => setConfirm(null)}
          onConfirm={() => void runConfirm()}
        />
      )}
    </div>
  );
}
