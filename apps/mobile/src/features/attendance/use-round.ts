import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as Crypto from 'expo-crypto';
import {
  MqttTopics,
  countByStatus,
  type AttendanceCommand,
  type AttendanceEventMessage,
  type AttendanceStatus,
  type RoundSnapshotResponse,
  type RoundStatusMessage,
} from '@tour/shared';
import { api, currentUser } from '../../lib/api';
import {
  REJECT_REASON,
  applyEvent,
  missedEvents,
  viewOf,
  type RoundData,
  type ViewPassenger,
} from './attendance-logic';
import { realtime, type ConnectionState } from '../../realtime/mqtt-client';
import { cache } from '../../storage/storage';
import { setPendingCount } from './pending-store';

export type MarkInput =
  | { status: AttendanceStatus; excuseReason?: string; actualTripBusId?: string | null }
  | { assignedTripBusId: string };

export interface Notice {
  id: number;
  tone: 'info' | 'warning' | 'error';
  text: string;
}

const cacheKey = (roundId: string) => `round:${roundId}`;

/**
 * Trạng thái điểm danh một Round trên app Guide:
 * - Mở app khi mất mạng: hiện bản lưu gần nhất + các lệnh chưa gửi.
 * - Thao tác lưu ngay vào outbox (hiện "Chờ đồng bộ"), gửi qua MQTT khi có mạng, tự gửi lại khi kết nối lại.
 * - Nhận Event của mọi Guide → cập nhật ngay; bỏ lỡ Event → tải lại snapshot.
 */
export function useRound(tripId: string, roundId: string) {
  const [data, setData] = useState<RoundData>({ snapshot: null, pending: [] });
  const [connection, setConnection] = useState<ConnectionState>(realtime.state);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notices, setNotices] = useState<Notice[]>([]);
  const dataRef = useRef(data);
  const loaded = useRef(false);
  const user = currentUser();

  const notify = useCallback((tone: Notice['tone'], text: string) => {
    const id = Date.now() + Math.random();
    setNotices(n => [...n.slice(-2), { id, tone, text }]);
    setTimeout(() => setNotices(n => n.filter(x => x.id !== id)), 4000);
  }, []);

  /** Cập nhật state + lưu xuống máy */
  const commit = useCallback(
    (updater: (prev: RoundData) => RoundData) => {
      const next = updater(dataRef.current);
      dataRef.current = next;
      setData(next);
      if (loaded.current) void cache.set(cacheKey(roundId), next);
      if (loaded.current) void setPendingCount(roundId, next.pending.length);
    },
    [roundId],
  );

  const reload = useCallback(async () => {
    try {
      const snapshot = await api<RoundSnapshotResponse>(`/api/rounds/${roundId}/snapshot`);
      commit(prev => ({ ...prev, snapshot }));
      setError(null);
    } catch (err) {
      if (!dataRef.current.snapshot) setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [roundId, commit]);

  const topic = MqttTopics.commands(tripId, roundId);

  /** Gửi lần lượt các lệnh đang chờ (server bỏ qua lệnh trùng eventId nên gửi lại an toàn) */
  const flush = useCallback(async () => {
    for (const cmd of dataRef.current.pending) {
      if (!(await realtime.publishCommand(topic, cmd))) return;
    }
  }, [topic]);

  // Bản lưu trên máy → snapshot mới từ server
  useEffect(() => {
    let cancelled = false;
    void cache.get<RoundData>(cacheKey(roundId)).then(saved => {
      if (cancelled) return;
      if (saved) {
        dataRef.current = saved;
        setData(saved);
        setLoading(false);
      }
      loaded.current = true;
      void reload();
    });
    return () => {
      cancelled = true;
    };
  }, [roundId, reload]);

  // Realtime
  useEffect(() => {
    const offEvents = realtime.subscribe(MqttTopics.events(tripId, roundId), (_t, body) => {
      const ev = body as AttendanceEventMessage;
      if (missedEvents(dataRef.current, ev)) void reload();
      let conflict = false;
      commit(prev => {
        const res = applyEvent(prev, ev);
        conflict = res.ownConflict;
        return res.data;
      });
      if (conflict) {
        const name = dataRef.current.snapshot?.passengers.find(
          p => p.tripPassengerId === ev.tripPassengerId,
        )?.fullName;
        notify(
          'warning',
          `${name ?? 'Khách'} vừa được người khác cập nhật – đã lấy trạng thái mới nhất`,
        );
      }
    });
    const offStatus = realtime.subscribe(MqttTopics.status(tripId, roundId), (_t, body) => {
      const msg = body as RoundStatusMessage;
      if (dataRef.current.snapshot?.status !== msg.status) {
        notify(
          'info',
          msg.type === 'ROUND_OPENED' ? 'Round đã mở – điểm danh được' : 'Round đã đóng',
        );
        void reload();
      }
    });
    const offNotify = user
      ? realtime.subscribe(MqttTopics.notify(tripId, user.userId), (_t, body) => {
          const ev = body as AttendanceEventMessage;
          if (ev.result !== 'REJECTED') return;
          if (!dataRef.current.pending.some(c => c.eventId === ev.eventId)) return;
          commit(prev => ({
            ...prev,
            pending: prev.pending.filter(c => c.eventId !== ev.eventId),
          }));
          notify('error', REJECT_REASON[ev.reason ?? ''] ?? 'Lệnh bị từ chối');
        })
      : () => undefined;
    const offState = realtime.onState(setConnection);
    // Kết nối lại: tải lại (bắt kịp Event bỏ lỡ) và gửi outbox
    const offConnect = realtime.onConnect(() => {
      void reload().then(flush);
    });
    if (realtime.connected) void flush();
    return () => {
      offEvents();
      offStatus();
      offNotify();
      offState();
      offConnect();
    };
  }, [tripId, roundId, user, commit, reload, flush, notify]);

  const passengers = useMemo(() => viewOf(data, user?.userId ?? null), [data, user]);

  /** Tạo lệnh từ trạng thái đang thấy (kể cả lệnh chờ) rồi gửi */
  const mark = useCallback(
    (p: ViewPassenger, input: MarkInput) => {
      const base: Omit<AttendanceCommand, 'type'> = {
        eventId: Crypto.randomUUID(),
        roundId,
        tripPassengerId: p.tripPassengerId,
        baseVersion: p.version,
        isOffline: !realtime.connected,
        clientTs: new Date().toISOString(),
      };
      const cmd: AttendanceCommand =
        'assignedTripBusId' in input
          ? { ...base, type: 'ASSIGNMENT_CHANGED', newAssignedTripBusId: input.assignedTripBusId }
          : {
              ...base,
              type: 'ATTENDANCE_MARKED',
              newAttendanceStatus: input.status,
              ...(input.status === 'EXCUSED' && input.excuseReason
                ? { excuseReason: input.excuseReason.slice(0, 255) }
                : {}),
              ...(input.actualTripBusId !== undefined
                ? { newActualTripBusId: input.actualTripBusId }
                : {}),
            };
      commit(prev => ({ ...prev, pending: [...prev.pending, cmd] }));
      void realtime.publishCommand(topic, cmd);
    },
    [roundId, topic, commit],
  );

  return {
    snapshot: data.snapshot,
    passengers,
    counts: countByStatus(passengers),
    pendingCount: data.pending.length,
    connection,
    loading,
    error,
    notices,
    reload,
    mark,
  };
}
