import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import {
  ATTENDANCE_STATUSES,
  MqttTopics,
  type AttendanceStatus,
  type MyTripItem,
  type PassengerRoundState,
  type TripDetailResponse,
  type RoundSnapshotResponse,
  type RoundStatus,
  type RoundStatusMessage,
  type RoundTransitionResponse,
} from '@tour/shared';
import type { DataSource, EntityManager } from 'typeorm';
import { MqttService } from '../realtime/mqtt.service.js';
import {
  RoundStateService,
  type RoundCloseData,
} from '../round-state/round-state.service.js';
import {
  RoundConflictException,
  RoundForbiddenException,
  RoundNotFoundException,
  isUuid,
} from './round.exceptions.js';

/** Người thao tác: Admin / Guide (từ JWT) hoặc hệ thống (lịch tự mở) */
export interface RoundActor {
  userId: string | null;
  role: 'ADMIN' | 'GUIDE' | 'SYSTEM';
}

export const SYSTEM_ACTOR: RoundActor = { userId: null, role: 'SYSTEM' };

interface RoundRow {
  round_id: string;
  trip_id: string;
  round_no: number;
  title: string;
  scheduled_at: Date;
  status: RoundStatus;
  opened_at: Date | null;
  closed_at: Date | null;
  trip_status: string;
}

interface AttendanceRow {
  trip_passenger_id: string;
  assigned_trip_bus_id: string | null;
  actual_trip_bus_id: string | null;
  attendance_status: AttendanceStatus;
  excuse_reason: string | null;
  final_version: number;
  updated_by: string | null;
  updated_at: Date | null;
}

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

const ACTIVE_TRIP = ['READY', 'IN_PROGRESS'];

/**
 * Mở / đóng Round (apps/api/src/modules/rounds/README.md).
 * - Mở: DRAFT → OPENED, nạp trạng thái điểm danh vào Redis, phát ROUND_OPENED.
 * - Đóng: khóa → chặn lệnh mới → khách chưa điểm danh thành ABSENT → ghi PostgreSQL trong
 *   một transaction → xóa Redis → phát ROUND_CLOSED. Ghi lỗi thì giữ nguyên Redis để thử lại.
 */
@Injectable()
export class RoundsService {
  private readonly logger = new Logger(RoundsService.name);

  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly state: RoundStateService,
    private readonly mqtt: MqttService,
    private readonly config: ConfigService,
  ) {}

  /* ------------------------------------------------------------------ */
  /* Mở Round                                                            */
  /* ------------------------------------------------------------------ */

  async open(
    roundId: string,
    actor: RoundActor,
    options: { closePrevious?: boolean } = {},
  ): Promise<RoundTransitionResponse> {
    const round = await this.loadRound(roundId);
    if (round.status === 'OPENED') {
      throw new RoundConflictException(
        'ROUND_ALREADY_OPEN',
        `${round.title} đang mở`,
      );
    }
    if (round.status === 'CLOSED') {
      throw new RoundConflictException(
        'ROUND_CLOSED',
        `${round.title} đã đóng, không mở lại được`,
      );
    }
    if (!ACTIVE_TRIP.includes(round.trip_status)) {
      throw new RoundConflictException(
        'TRIP_NOT_ACTIVE',
        'Trip chưa tạo xong hoặc đã kết thúc',
        { tripStatus: round.trip_status },
      );
    }

    // Mỗi Trip chỉ một Round mở (UQ_rounds_one_opened_per_trip)
    const [other] = (await this.db.query(
      `SELECT round_id, title FROM rounds
        WHERE trip_id = $1 AND status = 'OPENED' AND round_id <> $2`,
      [round.trip_id, roundId],
    )) as Array<{ round_id: string; title: string }>;
    let closedRoundId: string | undefined;
    if (other) {
      if (!options.closePrevious) {
        throw new RoundConflictException(
          'ROUND_ANOTHER_OPEN',
          `${other.title} đang mở – đóng Round đó trước`,
          { openRoundId: other.round_id, openRoundTitle: other.title },
        );
      }
      await this.close(other.round_id, actor);
      closedRoundId = other.round_id;
    }

    let initialized = false;
    let openedAt: Date;
    try {
      openedAt = await this.db.transaction(async (manager) => {
        const updated = (await manager.query(
          `UPDATE rounds SET status = 'OPENED', opened_at = now()
            WHERE round_id = $1 AND status = 'DRAFT'
        RETURNING opened_at`,
          [roundId],
        )) as [Array<{ opened_at: Date }>, number];
        const row = updated[0][0];
        if (!row) {
          throw new RoundConflictException(
            'ROUND_ALREADY_OPEN',
            `${round.title} vừa được mở bởi thao tác khác`,
          );
        }
        const attendance = await this.loadAttendance(manager, roundId);
        const buses = (await manager.query(
          `SELECT trip_bus_id FROM trip_buses WHERE trip_id = $1`,
          [round.trip_id],
        )) as Array<{ trip_bus_id: string }>;
        await this.state.initialize(
          roundId,
          round.trip_id,
          attendance.map(toState),
          buses.map((b) => b.trip_bus_id),
        );
        initialized = true;
        await manager.query(
          `UPDATE trips SET status = 'IN_PROGRESS', updated_at = now()
            WHERE trip_id = $1 AND status = 'READY'`,
          [round.trip_id],
        );
        return row.opened_at;
      });
    } catch (err) {
      if (initialized) {
        await this.state
          .clear(roundId)
          .catch((e: Error) =>
            this.logger.error(`Không dọn được Redis: ${e.message}`),
          );
      }
      if ((err as { code?: string }).code === '23505') {
        throw new RoundConflictException(
          'ROUND_ANOTHER_OPEN',
          'Một Round khác của Trip vừa được mở',
        );
      }
      throw err;
    }

    this.logger.log(
      `Mở ${round.title} (${roundId}) – ${actor.role}${closedRoundId ? `, đã đóng ${closedRoundId}` : ''}`,
    );
    await this.publishStatus(round.trip_id, roundId, 'ROUND_OPENED', openedAt);
    return {
      roundId,
      tripId: round.trip_id,
      status: 'OPENED',
      openedAt: openedAt.toISOString(),
      closedAt: null,
      ...(closedRoundId ? { closedRoundId } : {}),
    };
  }

  /* ------------------------------------------------------------------ */
  /* Đóng Round                                                          */
  /* ------------------------------------------------------------------ */

  async close(
    roundId: string,
    actor: RoundActor,
  ): Promise<RoundTransitionResponse> {
    const round = await this.loadRound(roundId);
    this.assertCanClose(round);

    const lockMs = this.config.get<number>('rounds.closeLockMs', 60_000);
    const token = await this.state.acquireLock(roundId, lockMs);
    if (!token) {
      throw new RoundConflictException(
        'ROUND_BUSY',
        `${round.title} đang được đóng, thử lại sau ít giây`,
      );
    }

    let outcome: { closedAt: Date; autoAbsent: number; eventsSaved: number };
    try {
      // Bản API khác có thể vừa đóng xong trước khi mình lấy được khóa
      this.assertCanClose(await this.loadRound(roundId));
      const data = await this.state.beginClose(roundId);
      try {
        outcome = await this.db.transaction((manager) =>
          this.persistClose(manager, round, data),
        );
      } catch (err) {
        if (data.hasState) await this.state.abortClose(roundId);
        this.logger.error(
          `Đóng ${roundId} thất bại, giữ nguyên dữ liệu Redis: ${(err as Error).message}`,
        );
        throw err;
      }
      await this.state
        .clear(roundId)
        .catch((e: Error) =>
          this.logger.warn(`Không xóa được Redis của ${roundId}: ${e.message}`),
        );
    } finally {
      await this.state.releaseLock(roundId, token).catch(() => undefined);
    }

    this.logger.log(
      `Đóng ${round.title} (${roundId}) – ${actor.role}: ${outcome.autoAbsent} khách tự thành Vắng, ${outcome.eventsSaved} Event`,
    );
    await this.publishStatus(
      round.trip_id,
      roundId,
      'ROUND_CLOSED',
      outcome.closedAt,
    );
    return {
      roundId,
      tripId: round.trip_id,
      status: 'CLOSED',
      openedAt: round.opened_at?.toISOString() ?? null,
      closedAt: outcome.closedAt.toISOString(),
      autoAbsent: outcome.autoAbsent,
      eventsSaved: outcome.eventsSaved,
    };
  }

  private assertCanClose(round: RoundRow): void {
    if (round.status === 'DRAFT') {
      throw new RoundConflictException(
        'ROUND_NOT_OPEN',
        `${round.title} chưa mở`,
      );
    }
    if (round.status === 'CLOSED') {
      throw new RoundConflictException(
        'ROUND_CLOSED',
        `${round.title} đã đóng`,
      );
    }
  }

  /** Ghi trạng thái cuối + nhật ký Event xuống PostgreSQL (một transaction) */
  private async persistClose(
    manager: EntityManager,
    round: RoundRow,
    data: RoundCloseData,
  ): Promise<{ closedAt: Date; autoAbsent: number; eventsSaved: number }> {
    const closedAt = new Date();
    const closedIso = closedAt.toISOString();

    let states = data.states;
    let lastSeq = data.lastSeq;
    if (!data.hasState) {
      // Redis mất dữ liệu (hết hạn / bị xóa) → đóng bằng trạng thái trong PostgreSQL
      this.logger.warn(
        `Round ${round.round_id} không còn trạng thái trong Redis – đóng bằng dữ liệu PostgreSQL`,
      );
      states = (await this.loadAttendance(manager, round.round_id)).map(
        toState,
      );
      const [max] = (await manager.query(
        `SELECT COALESCE(MAX(round_seq), 0)::int AS seq FROM round_events WHERE round_id = $1`,
        [round.round_id],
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
          round.round_id,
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
          round.round_id,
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

    const closed = (await manager.query(
      `UPDATE rounds SET status = 'CLOSED', closed_at = $2
        WHERE round_id = $1 AND status = 'OPENED'
    RETURNING round_id`,
      [round.round_id, closedAt],
    )) as [unknown[], number];
    if (closed[1] !== 1) {
      throw new RoundConflictException(
        'ROUND_NOT_OPEN',
        `${round.title} không còn ở trạng thái mở`,
      );
    }

    // Round cuối cùng đã đóng → Trip hoàn thành
    await manager.query(
      `UPDATE trips SET status = 'COMPLETED', updated_at = now()
        WHERE trip_id = $1 AND status = 'IN_PROGRESS'
          AND NOT EXISTS (SELECT 1 FROM rounds WHERE trip_id = $1 AND status <> 'CLOSED')`,
      [round.trip_id],
    );

    return { closedAt, autoAbsent, eventsSaved };
  }

  /* ------------------------------------------------------------------ */
  /* Đọc                                                                 */
  /* ------------------------------------------------------------------ */

  /** Trạng thái điểm danh của một Round: Redis khi đang mở, PostgreSQL khi chưa mở / đã đóng */
  async snapshot(
    roundId: string,
    user: RoundActor,
  ): Promise<RoundSnapshotResponse> {
    const round = await this.loadRound(roundId);
    await this.assertTripAccess(round.trip_id, user);

    const rows = (await this.db.query(
      `SELECT ra.*, tp.passenger_code, tp.full_name, tp.phone, tp.note
         FROM round_attendance ra
         JOIN trip_passengers tp ON tp.trip_passenger_id = ra.trip_passenger_id
        WHERE ra.round_id = $1
        ORDER BY tp.passenger_code`,
      [roundId],
    )) as Array<
      AttendanceRow & {
        passenger_code: string;
        full_name: string;
        phone: string | null;
        note: string | null;
      }
    >;

    let live: Map<string, PassengerRoundState> | null = null;
    let lastSeq: number;
    const meta =
      round.status === 'OPENED' ? await this.state.getMeta(roundId) : null;
    if (meta) {
      const snap = await this.state.getSnapshot(roundId);
      live = new Map(snap.states.map((s) => [s.tripPassengerId, s]));
      lastSeq = snap.lastSeq;
    } else {
      const [max] = (await this.db.query(
        `SELECT COALESCE(MAX(round_seq), 0)::int AS seq FROM round_events WHERE round_id = $1`,
        [roundId],
      )) as Array<{ seq: number }>;
      lastSeq = max.seq;
    }

    const counts = Object.fromEntries(
      ATTENDANCE_STATUSES.map((s) => [s, 0]),
    ) as Record<AttendanceStatus, number>;
    const passengers = rows.map((r) => {
      const st = live?.get(r.trip_passenger_id) ?? toState(r);
      counts[st.status] += 1;
      return {
        ...st,
        passengerCode: r.passenger_code,
        fullName: r.full_name,
        phone: r.phone,
        note: r.note,
      };
    });

    return {
      roundId,
      tripId: round.trip_id,
      roundNo: round.round_no,
      title: round.title,
      scheduledAt: round.scheduled_at.toISOString(),
      status: round.status,
      openedAt: round.opened_at?.toISOString() ?? null,
      closedAt: round.closed_at?.toISOString() ?? null,
      lastSeq,
      passengers,
      counts,
    };
  }

  /** Danh sách Round của Trip (Admin, Guide thuộc Trip) */
  async listForTrip(tripId: string, user: RoundActor) {
    if (!isUuid(tripId)) throw new RoundNotFoundException();
    await this.assertTripAccess(tripId, user);
    const rows = (await this.db.query(
      `SELECT round_id, round_no, title, scheduled_at, status, opened_at, closed_at
         FROM rounds WHERE trip_id = $1 ORDER BY round_no`,
      [tripId],
    )) as Array<
      Pick<
        RoundRow,
        | 'round_id'
        | 'round_no'
        | 'title'
        | 'scheduled_at'
        | 'status'
        | 'opened_at'
        | 'closed_at'
      >
    >;
    return rows.map((r) => ({
      roundId: r.round_id,
      roundNo: r.round_no,
      title: r.title,
      scheduledAt: r.scheduled_at.toISOString(),
      status: r.status,
      openedAt: r.opened_at?.toISOString() ?? null,
      closedAt: r.closed_at?.toISOString() ?? null,
    }));
  }

  /** Chi tiết Trip cho trang Trip (web) và app Guide: xe, Round, Guide theo Xe × Round */
  async tripDetail(
    tripId: string,
    user: RoundActor,
  ): Promise<TripDetailResponse> {
    if (!isUuid(tripId)) throw new RoundNotFoundException();
    const [trip] = (await this.db.query(
      `SELECT t.trip_id, t.name, t.code, t.status, t.sheet_url,
              to_char(t.start_date, 'YYYY-MM-DD') AS start_date,
              to_char(t.end_date, 'YYYY-MM-DD') AS end_date,
              (SELECT count(*)::int FROM trip_passengers p WHERE p.trip_id = t.trip_id) AS passengers,
              (SELECT count(*)::int FROM trip_passengers p
                WHERE p.trip_id = t.trip_id AND p.is_joining) AS joining
         FROM trips t WHERE t.trip_id = $1 AND t.status <> 'DRAFT'`,
      [tripId],
    )) as Array<{
      trip_id: string;
      name: string;
      code: string | null;
      status: TripDetailResponse['status'];
      sheet_url: string | null;
      start_date: string | null;
      end_date: string | null;
      passengers: number;
      joining: number;
    }>;
    if (!trip) throw new RoundNotFoundException();
    await this.assertTripAccess(tripId, user);

    const [buses, rounds, guides] = (await Promise.all([
      this.db.query(
        `SELECT tb.trip_bus_id, tb.bus_id, tb.bus_code, b.plate_number, b.capacity, b.image_url, tb.note,
                tb.driver_name, tb.driver_phone
           FROM trip_buses tb JOIN buses b ON b.bus_id = tb.bus_id
          WHERE tb.trip_id = $1 ORDER BY tb.bus_code`,
        [tripId],
      ),
      this.db.query(
        `SELECT round_id, round_no, title, scheduled_at, status, opened_at, closed_at
           FROM rounds WHERE trip_id = $1 ORDER BY round_no`,
        [tripId],
      ),
      this.db.query(
        `SELECT rbg.round_id, rbg.trip_bus_id, u.user_id, u.full_name, u.email, u.phone
           FROM round_bus_guides rbg
           JOIN rounds r ON r.round_id = rbg.round_id
           JOIN users u ON u.user_id = rbg.guide_id
          WHERE r.trip_id = $1`,
        [tripId],
      ),
    ])) as [
      Array<{
        trip_bus_id: string;
        bus_id: string;
        bus_code: string;
        plate_number: string;
        capacity: number;
        image_url: string | null;
        note: string | null;
        driver_name: string | null;
        driver_phone: string | null;
      }>,
      Array<
        Pick<
          RoundRow,
          | 'round_id'
          | 'round_no'
          | 'title'
          | 'scheduled_at'
          | 'status'
          | 'opened_at'
          | 'closed_at'
        >
      >,
      Array<{
        round_id: string;
        trip_bus_id: string;
        user_id: string;
        full_name: string;
        email: string;
        phone: string | null;
      }>,
    ];

    return {
      tripId,
      name: trip.name,
      code: trip.code,
      status: trip.status,
      startDate: trip.start_date,
      endDate: trip.end_date,
      sheetUrl: trip.sheet_url,
      passengers: trip.passengers,
      joining: trip.joining,
      buses: buses.map((b) => ({
        tripBusId: b.trip_bus_id,
        busId: b.bus_id,
        code: b.bus_code,
        plate: b.plate_number,
        capacity: b.capacity,
        note: b.note,
        imageUrl: b.image_url,
        driverName: b.driver_name,
        driverPhone: b.driver_phone,
      })),
      rounds: rounds.map((r) => ({
        roundId: r.round_id,
        roundNo: r.round_no,
        title: r.title,
        scheduledAt: r.scheduled_at.toISOString(),
        status: r.status,
        openedAt: r.opened_at?.toISOString() ?? null,
        closedAt: r.closed_at?.toISOString() ?? null,
        guides: guides
          .filter((g) => g.round_id === r.round_id)
          .map((g) => ({
            tripBusId: g.trip_bus_id,
            guideId: g.user_id,
            fullName: g.full_name,
            email: g.email,
            phone: g.phone,
          })),
      })),
    };
  }

  /** Trip mà Guide được phân công, còn đang diễn ra hoặc sắp diễn ra */
  async myTrips(userId: string): Promise<MyTripItem[]> {
    const rows = (await this.db.query(
      `SELECT t.trip_id, t.name, t.code, t.status,
              to_char(t.start_date, 'YYYY-MM-DD') AS start_date,
              to_char(t.end_date, 'YYYY-MM-DD') AS end_date,
              (SELECT json_build_object('roundId', r.round_id, 'title', r.title, 'roundNo', r.round_no)
                 FROM rounds r WHERE r.trip_id = t.trip_id AND r.status = 'OPENED' LIMIT 1) AS open_round,
              (SELECT json_build_object('roundId', r.round_id, 'title', r.title, 'roundNo', r.round_no,
                                        'scheduledAt', r.scheduled_at)
                 FROM rounds r WHERE r.trip_id = t.trip_id AND r.status = 'DRAFT'
                ORDER BY r.scheduled_at, r.round_no LIMIT 1) AS next_round
         FROM trips t
        WHERE t.status IN ('READY', 'IN_PROGRESS')
          AND EXISTS (SELECT 1 FROM round_bus_guides rbg JOIN rounds r ON r.round_id = rbg.round_id
                       WHERE r.trip_id = t.trip_id AND rbg.guide_id = $1)
        ORDER BY (t.status = 'IN_PROGRESS') DESC, t.start_date, t.name`,
      [userId],
    )) as Array<{
      trip_id: string;
      name: string;
      code: string | null;
      status: MyTripItem['status'];
      start_date: string | null;
      end_date: string | null;
      open_round: MyTripItem['openRound'];
      next_round:
        | (Omit<NonNullable<MyTripItem['nextRound']>, 'scheduledAt'> & {
            scheduledAt: string;
          })
        | null;
    }>;
    return rows.map((r) => ({
      tripId: r.trip_id,
      name: r.name,
      code: r.code,
      status: r.status,
      startDate: r.start_date,
      endDate: r.end_date,
      openRound: r.open_round,
      nextRound: r.next_round
        ? {
            ...r.next_round,
            scheduledAt: new Date(r.next_round.scheduledAt).toISOString(),
          }
        : null,
    }));
  }

  /** Admin, hoặc Guide được phân công ở bất kỳ Xe × Round nào của Trip */
  async canAccessTrip(tripId: string, user: RoundActor): Promise<boolean> {
    if (user.role === 'ADMIN' || user.role === 'SYSTEM') return true;
    if (!user.userId) return false;
    const rows = (await this.db.query(
      `SELECT 1 FROM round_bus_guides rbg
         JOIN rounds r ON r.round_id = rbg.round_id
        WHERE r.trip_id = $1 AND rbg.guide_id = $2
        LIMIT 1`,
      [tripId, user.userId],
    )) as unknown[];
    return rows.length > 0;
  }

  private async assertTripAccess(
    tripId: string,
    user: RoundActor,
  ): Promise<void> {
    if (!(await this.canAccessTrip(tripId, user))) {
      throw new RoundForbiddenException();
    }
  }

  /** Round quá giờ cần tự mở: sớm nhất mỗi Trip, trong khoảng ân hạn */
  async findDueRounds(
    now: Date,
  ): Promise<Array<{ round_id: string; trip_id: string }>> {
    const graceMin = this.config.get<number>('rounds.autoOpenGraceMin', 360);
    return (await this.db.query(
      `SELECT DISTINCT ON (r.trip_id) r.round_id, r.trip_id
         FROM rounds r
         JOIN trips t ON t.trip_id = r.trip_id
        WHERE r.status = 'DRAFT'
          AND t.status IN ('READY', 'IN_PROGRESS')
          AND r.scheduled_at <= $1
          AND r.scheduled_at >= $1::timestamptz - make_interval(mins => $2::int)
        ORDER BY r.trip_id, r.scheduled_at, r.round_no`,
      [now, graceMin],
    )) as Array<{ round_id: string; trip_id: string }>;
  }

  async loadRound(roundId: string): Promise<RoundRow> {
    if (!isUuid(roundId)) throw new RoundNotFoundException();
    const [row] = (await this.db.query(
      `SELECT r.round_id, r.trip_id, r.round_no, r.title, r.scheduled_at, r.status,
              r.opened_at, r.closed_at, t.status AS trip_status
         FROM rounds r JOIN trips t ON t.trip_id = r.trip_id
        WHERE r.round_id = $1`,
      [roundId],
    )) as RoundRow[];
    if (!row) throw new RoundNotFoundException();
    return row;
  }

  private async loadAttendance(
    manager: EntityManager | DataSource,
    roundId: string,
  ): Promise<AttendanceRow[]> {
    return (await manager.query(
      `SELECT trip_passenger_id, assigned_trip_bus_id, actual_trip_bus_id, attendance_status,
              excuse_reason, final_version, updated_by, updated_at
         FROM round_attendance WHERE round_id = $1`,
      [roundId],
    )) as AttendanceRow[];
  }

  private async publishStatus(
    tripId: string,
    roundId: string,
    type: RoundStatusMessage['type'],
    at: Date,
  ): Promise<void> {
    const message: RoundStatusMessage = {
      type,
      tripId,
      roundId,
      status: type === 'ROUND_OPENED' ? 'OPENED' : 'CLOSED',
      at: at.toISOString(),
    };
    // retained: app mở sau vẫn biết ngay Round đang mở hay đã đóng
    await this.mqtt.publish(MqttTopics.status(tripId, roundId), message, {
      retain: true,
    });
  }
}

function toState(r: AttendanceRow): PassengerRoundState {
  return {
    tripPassengerId: r.trip_passenger_id,
    assignedTripBusId: r.assigned_trip_bus_id,
    actualTripBusId: r.actual_trip_bus_id,
    status: r.attendance_status,
    excuseReason: r.excuse_reason,
    version: Number(r.final_version),
    updatedBy: r.updated_by,
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : null,
  };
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
