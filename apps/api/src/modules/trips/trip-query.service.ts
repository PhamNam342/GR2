import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { MyTripItem, RoundStatus, TripDetailResponse } from '@tour/shared';
import type { DataSource } from 'typeorm';
import type { AccessActor } from '../../common/access/access-actor.js';
import { RoundNotFoundException } from '../../common/access/access.exceptions.js';
import { isUuid } from '../../common/utils/uuid.util.js';
import { TripAccessService } from './access/trip-access.service.js';

interface RoundListRow {
  round_id: string;
  round_no: number;
  title: string;
  scheduled_at: Date;
  status: RoundStatus;
  opened_at: Date | null;
  closed_at: Date | null;
}

/**
 * Đọc Trip đã tạo cho trang chi tiết (web) và app Guide.
 * Tách khỏi TripsService (tạo / nháp Trip) vì chỉ đọc và mở cho cả Guide.
 */
@Injectable()
export class TripQueryService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly access: TripAccessService,
  ) {}

  /** Danh sách Round của Trip (Admin, Guide thuộc Trip) */
  async listForTrip(tripId: string, user: AccessActor) {
    if (!isUuid(tripId)) throw new RoundNotFoundException();
    await this.access.assertTripAccess(tripId, user);
    const rows = (await this.db.query(
      `SELECT round_id, round_no, title, scheduled_at, status, opened_at, closed_at
         FROM rounds WHERE trip_id = $1 ORDER BY round_no`,
      [tripId],
    )) as Array<RoundListRow>;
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
    user: AccessActor,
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
    await this.access.assertTripAccess(tripId, user);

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
      Array<RoundListRow>,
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
}
