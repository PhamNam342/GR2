import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import {
  ATTENDANCE_STATUSES,
  MqttTopics,
  type AttendanceStatus,
  type PassengerRoundState,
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
import type { AccessActor } from '../../common/access/access-actor.js';
import { RoundNotFoundException } from '../../common/access/access.exceptions.js';
import { isUuid } from '../../common/utils/uuid.util.js';
import {
  loadAttendance,
  toState,
  type AttendanceRow,
} from '../backup/round-attendance.mapper.js';
import { RoundBackupService } from '../backup/round-backup.service.js';
import { TripAccessService } from '../trips/access/trip-access.service.js';
import { RoundConflictException } from './round.exceptions.js';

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
    private readonly access: TripAccessService,
    private readonly backup: RoundBackupService,
  ) {}

  /* ------------------------------------------------------------------ */
  /* Mở Round                                                            */
  /* ------------------------------------------------------------------ */

  async open(
    roundId: string,
    actor: AccessActor,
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
        const attendance = await loadAttendance(manager, roundId);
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
    actor: AccessActor,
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

  /** Đóng trong một transaction: sao lưu điểm danh (module backup) rồi chuyển Round sang CLOSED */
  private async persistClose(
    manager: EntityManager,
    round: RoundRow,
    data: RoundCloseData,
  ): Promise<{ closedAt: Date; autoAbsent: number; eventsSaved: number }> {
    const closedAt = new Date();
    const { autoAbsent, eventsSaved } = await this.backup.persist(
      manager,
      round.round_id,
      data,
      closedAt,
    );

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
    user: AccessActor,
  ): Promise<RoundSnapshotResponse> {
    const round = await this.loadRound(roundId);
    await this.access.assertTripAccess(round.trip_id, user);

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
