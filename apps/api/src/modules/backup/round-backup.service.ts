import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import type { RoundCloseData } from '../round-state/round-state.service.js';
import { loadAttendance, toState } from './round-attendance.mapper.js';

/** Một dòng round_events chuẩn bị ghi */
/** Một dòng round_events chuẩn bị ghi */
interface EventRow {
  eventId: string;
  tripPassengerId: string;
  seq: number;
  type: string;
  source: string;
  baseVersion: number;
  appliedVersion: number | null;
  result: string;
  newStatus: string | null;
  excuseReason: string | null;
  newAssigned: string | null;
  newActual: string | null;
  isOffline: boolean;
  createdBy: string | null;
  clientTs: string;
  serverTs: string;
}

/**
 * Sao lưu kết quả điểm danh xuống PostgreSQL khi đóng Round
 * (docs/database.md mục 4.9–4.10). Chạy trong transaction của RoundsService.close().
 * Không đổi trạng thái Round / Trip – việc đó thuộc vòng đời Round (module rounds).
 */
@Injectable()
export class RoundBackupService {
  private readonly logger = new Logger(RoundBackupService.name);

  /** Ghi trạng thái cuối (round_attendance) + nhật ký Event (round_events); khách chưa điểm danh → Vắng */
  async persist(
    manager: EntityManager,
    roundId: string,
    data: RoundCloseData,
    closedAt: Date,
  ): Promise<{ autoAbsent: number; eventsSaved: number }> {
    const closedIso = closedAt.toISOString();

    let states = data.states;
    let lastSeq = data.lastSeq;
    if (!data.hasState) {
      // Redis mất dữ liệu (hết hạn / bị xóa) → đóng bằng trạng thái trong PostgreSQL
      this.logger.warn(
        `Round ${roundId} không còn trạng thái trong Redis – đóng bằng dữ liệu PostgreSQL`,
      );
      states = (await loadAttendance(manager, roundId)).map(toState);
      const [max] = (await manager.query(
        `SELECT COALESCE(MAX(round_seq), 0)::int AS seq FROM round_events WHERE round_id = $1`,
        [roundId],
      )) as Array<{ seq: number }>;
      lastSeq = max.seq;
    }

    // Khách chưa điểm danh khi đóng Round → Vắng (ghi Event SYSTEM để truy vết)
    const events: EventRow[] = data.events.map((e) => toEventRow(e));
    let autoAbsent = 0;
    const finals = states.map((s) => {
      if (s.status !== 'UNMARKED') return s;
      autoAbsent += 1;
      lastSeq += 1;
      events.push({
        eventId: randomUUID(),
        tripPassengerId: s.tripPassengerId,
        seq: lastSeq,
        type: 'ATTENDANCE_MARKED',
        source: 'SYSTEM',
        baseVersion: s.version,
        appliedVersion: s.version + 1,
        result: 'APPLIED',
        newStatus: 'ABSENT',
        excuseReason: null,
        newAssigned: null,
        newActual: null,
        isOffline: false,
        createdBy: null,
        clientTs: closedIso,
        serverTs: closedIso,
      });
      return {
        ...s,
        status: 'ABSENT' as const,
        version: s.version + 1,
        updatedBy: null,
        updatedAt: closedIso,
      };
    });

    if (finals.length > 0) {
      await manager.query(
        `UPDATE round_attendance ra
            SET assigned_trip_bus_id = u.assigned,
                actual_trip_bus_id   = u.actual,
                attendance_status    = u.status,
                excuse_reason        = u.reason,
                final_version        = u.version,
                updated_by           = u.updated_by,
                updated_at           = u.updated_at
           FROM unnest($2::uuid[], $3::uuid[], $4::uuid[], $5::attendance_status[],
                       $6::varchar[], $7::int[], $8::uuid[], $9::timestamptz[])
                AS u(id, assigned, actual, status, reason, version, updated_by, updated_at)
          WHERE ra.round_id = $1 AND ra.trip_passenger_id = u.id`,
        [
          roundId,
          finals.map((s) => s.tripPassengerId),
          finals.map((s) => s.assignedTripBusId),
          finals.map((s) => s.actualTripBusId),
          finals.map((s) => s.status),
          finals.map((s) => s.excuseReason),
          finals.map((s) => s.version),
          finals.map((s) => s.updatedBy),
          finals.map((s) => s.updatedAt),
        ],
      );
    }

    let eventsSaved = 0;
    for (let i = 0; i < events.length; i += 1000) {
      const chunk = events.slice(i, i + 1000);
      const res = (await manager.query(
        `INSERT INTO round_events
           (event_id, round_id, trip_passenger_id, round_seq, event_type, source,
            base_version, applied_version, result, new_attendance_status, excuse_reason,
            new_assigned_trip_bus_id, new_actual_trip_bus_id, is_offline, created_by,
            client_ts, server_ts)
         SELECT e.id, $1, e.tp, e.seq, e.type, e.source, e.base, e.applied, e.result,
                e.status, e.reason, e.assigned, e.actual, e.offline, e.created_by,
                e.client_ts, e.server_ts
           FROM unnest($2::uuid[], $3::uuid[], $4::int[], $5::event_type[], $6::event_source[],
                       $7::int[], $8::int[], $9::event_result[], $10::attendance_status[],
                       $11::varchar[], $12::uuid[], $13::uuid[], $14::bool[], $15::uuid[],
                       $16::timestamptz[], $17::timestamptz[])
                AS e(id, tp, seq, type, source, base, applied, result, status, reason,
                     assigned, actual, offline, created_by, client_ts, server_ts)
         ON CONFLICT (event_id) DO NOTHING
         RETURNING event_id`,
        [
          roundId,
          chunk.map((e) => e.eventId),
          chunk.map((e) => e.tripPassengerId),
          chunk.map((e) => e.seq),
          chunk.map((e) => e.type),
          chunk.map((e) => e.source),
          chunk.map((e) => e.baseVersion),
          chunk.map((e) => e.appliedVersion),
          chunk.map((e) => e.result),
          chunk.map((e) => e.newStatus),
          chunk.map((e) => e.excuseReason),
          chunk.map((e) => e.newAssigned),
          chunk.map((e) => e.newActual),
          chunk.map((e) => e.isOffline),
          chunk.map((e) => e.createdBy),
          chunk.map((e) => e.clientTs),
          chunk.map((e) => e.serverTs),
        ],
      )) as unknown[];
      eventsSaved += res.length;
    }

    return { autoAbsent, eventsSaved };
  }
}

function toEventRow(e: RoundCloseData['events'][number]): EventRow {
  const ev = e.event as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === 'string' ? v : null);
  return {
    eventId: String(ev.eventId),
    tripPassengerId: String(ev.tripPassengerId),
    seq: e.seq,
    type: String(ev.type),
    source: str(ev.source) ?? 'MOBILE',
    baseVersion: Number(ev.baseVersion),
    appliedVersion: e.appliedVersion,
    result: e.result,
    newStatus: str(ev.newAttendanceStatus),
    excuseReason: str(ev.excuseReason),
    newAssigned: str(ev.newAssignedTripBusId),
    newActual: str(ev.newActualTripBusId),
    isOffline: ev.isOffline === true,
    createdBy: str(ev.createdBy),
    clientTs: String(ev.clientTs),
    serverTs: String(ev.serverTs),
  };
}
