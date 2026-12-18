import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import type { SheetPreviewData, TripSheetResult } from '@tour/shared';
import { DataSource } from 'typeorm';
import { Trip } from '../../database/entities/index.js';
import {
  AppsScriptClient,
  AppsScriptError,
} from '../sheets/apps-script.client.js';
import {
  GoogleSheetsClient,
  GoogleWriteError,
} from '../sheets/google-sheets.client.js';
import { SheetReadException } from '../sheets/sheet-read.exception.js';
import { buildTripSheetTabs } from '../sheets/sheet-writer.js';
import { TripConflictException } from './trip.exceptions.js';

/**
 * Tự tạo Google Sheet cho Trip nhập thủ công (README module trips mục 4b).
 *
 * Hai cách, ưu tiên theo thứ tự:
 *  1. Apps Script web app (APPS_SCRIPT_WEBAPP_URL + APPS_SCRIPT_SECRET) – Sheet nằm trong Drive
 *     Gmail của chủ script. Dùng khi không có Google Workspace / Shared Drive.
 *  2. Service account + GOOGLE_SHEETS_FOLDER_ID trong Shared Drive.
 *
 * Dữ liệu lấy từ database (không lấy từ body) nên dùng chung cho lần tạo đầu và nút "Thử lại".
 * Tạo Sheet là việc phụ: lỗi không rollback Trip, chỉ trả về FAILED để Admin thử lại.
 */
@Injectable()
export class TripSheetService {
  private readonly logger = new Logger(TripSheetService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly client: GoogleSheetsClient,
    private readonly appsScript: AppsScriptClient,
    private readonly config: ConfigService,
  ) {}

  /**
   * Tạo Sheet cho Trip đã tạo (READY) chưa có link Sheet, rồi lưu link vào Trip.
   * @param shareWith email Admin được cấp quyền chỉnh sửa Sheet
   */
  async provision(
    tripId: string,
    shareWith?: string,
  ): Promise<TripSheetResult> {
    const trip = await this.dataSource
      .getRepository(Trip)
      .findOne({ where: { tripId } });
    if (!trip) throw new NotFoundException('Không tìm thấy Trip');
    if (trip.status === 'DRAFT') {
      throw new TripConflictException(
        'TRIP_NOT_READY',
        'Trip còn là nháp, tạo Trip trước rồi mới tạo Sheet',
      );
    }
    if (trip.sheetUrl) {
      return { status: 'CREATED', url: trip.sheetUrl };
    }

    const useAppsScript = this.appsScript.configured;
    const problem = this.appsScript.configProblem;
    if (!useAppsScript && problem) {
      return { status: 'NOT_CONFIGURED', message: problem };
    }
    if (!useAppsScript && !this.client.serviceAccountEmail) {
      return {
        status: 'NOT_CONFIGURED',
        message:
          'Chưa cấu hình tạo Google Sheet: đặt APPS_SCRIPT_WEBAPP_URL + APPS_SCRIPT_SECRET (Apps Script), hoặc service account + GOOGLE_SHEETS_FOLDER_ID (Shared Drive).',
      };
    }

    try {
      const data = await this.loadTripData(tripId);
      const title =
        [trip.code, trip.name].filter(Boolean).join(' · ') || 'Trip';
      const tabs = buildTripSheetTabs(data);
      const created = useAppsScript
        ? await this.appsScript.createSpreadsheet({
            tripId,
            title,
            tabs,
            // Service account cần quyền để đọc lại / đồng bộ Sheet về sau
            editors: [shareWith ?? '', this.client.serviceAccountEmail],
          })
        : await this.client.createSpreadsheet({
            title,
            tabs,
            folderId:
              this.config.get<string>('google.sheetsFolderId', '') || undefined,
            shareWith,
          });
      // Chỉ ghi khi Trip vẫn chưa có Sheet (2 request "Thử lại" song song)
      const update = await this.dataSource
        .createQueryBuilder()
        .update(Trip)
        .set({
          sheetUrl: created.url,
          sheetSpreadsheetId: created.spreadsheetId,
        })
        .where('trip_id = :tripId AND sheet_url IS NULL', { tripId })
        .execute();
      if (!update.affected) {
        const fresh = await this.dataSource
          .getRepository(Trip)
          .findOne({ where: { tripId } });
        return { status: 'CREATED', url: fresh?.sheetUrl ?? created.url };
      }
      this.logger.log(`Đã tạo Google Sheet cho Trip ${trip.code ?? tripId}`);
      return { status: 'CREATED', url: created.url };
    } catch (err) {
      if (
        err instanceof SheetReadException &&
        err.code === 'SHEET_NOT_CONFIGURED'
      ) {
        return { status: 'NOT_CONFIGURED', message: err.message };
      }
      const message = this.describeError(err);
      this.logger.warn(
        `Không tạo được Sheet cho Trip ${trip.code ?? tripId}: ${message}`,
      );
      return { status: 'FAILED', message };
    }
  }

  private describeError(err: unknown): string {
    if (err instanceof SheetReadException) return err.message;
    if (err instanceof AppsScriptError) return err.message;
    if (err instanceof GoogleWriteError) {
      if (/quota|storage/i.test(err.googleMessage)) {
        return 'Service account không có dung lượng Drive. Dùng Apps Script (APPS_SCRIPT_WEBAPP_URL) hoặc đặt GOOGLE_SHEETS_FOLDER_ID là thư mục trong Shared Drive.';
      }
      if (err.status === 403 || err.status === 404) {
        return `Google từ chối tạo Sheet (${err.status}): ${err.googleMessage}. Kiểm tra đã bật Google Drive API và service account có quyền với thư mục GOOGLE_SHEETS_FOLDER_ID.`;
      }
      return `Google trả lỗi ${err.status}: ${err.googleMessage}`;
    }
    return 'Không tạo được Google Sheet, thử lại sau';
  }

  /** Đọc lại Trip từ database theo đúng hình dạng dữ liệu Sheet */
  async loadTripData(tripId: string): Promise<SheetPreviewData> {
    const q = <T>(sql: string) =>
      this.dataSource.query(sql, [tripId]) as Promise<T[]>;

    const [passengers, buses, rounds, assignments, excused] = await Promise.all(
      [
        q<{
          code: string;
          full_name: string;
          phone: string | null;
          bus_code: string | null;
          note: string | null;
          is_joining: boolean;
        }>(`
          SELECT tp.passenger_code AS code, tp.full_name, tp.phone, tb.bus_code,
                 tp.note, tp.is_joining
          FROM trip_passengers tp
          LEFT JOIN trip_buses tb ON tb.trip_bus_id = tp.planned_trip_bus_id
          WHERE tp.trip_id = $1
          ORDER BY tp.sheet_row NULLS LAST, tp.passenger_code`),
        q<{
          code: string;
          plate: string;
          capacity: number;
          note: string | null;
          driver_name: string | null;
          driver_phone: string | null;
        }>(`
          SELECT tb.bus_code AS code, b.plate_number AS plate, b.capacity, tb.note,
                 tb.driver_name, tb.driver_phone
          FROM trip_buses tb JOIN buses b ON b.bus_id = tb.bus_id
          WHERE tb.trip_id = $1
          ORDER BY tb.bus_code`),
        q<{
          round_no: number;
          title: string;
          scheduled_at: Date;
          note: string | null;
        }>(`
          SELECT round_no, title, scheduled_at, note FROM rounds
          WHERE trip_id = $1 ORDER BY round_no`),
        q<{
          bus_code: string;
          round_no: number;
          email: string;
          full_name: string;
          phone: string | null;
        }>(`
          SELECT tb.bus_code, r.round_no, u.email, u.full_name, u.phone
          FROM round_bus_guides rbg
          JOIN rounds r ON r.round_id = rbg.round_id
          JOIN trip_buses tb ON tb.trip_bus_id = rbg.trip_bus_id
          JOIN users u ON u.user_id = rbg.guide_id
          WHERE r.trip_id = $1`),
        // Khách tham gia chuyến nhưng báo nghỉ một số Round → cột "Không tham gia Round"
        q<{ code: string; round_no: number }>(`
          SELECT tp.passenger_code AS code, r.round_no
          FROM round_attendance ra
          JOIN trip_passengers tp ON tp.trip_passenger_id = ra.trip_passenger_id
          JOIN rounds r ON r.round_id = ra.round_id
          WHERE r.trip_id = $1 AND tp.is_joining AND ra.attendance_status = 'EXCUSED'`),
      ],
    );

    const excusedByCode = new Map<string, number[]>();
    for (const e of excused) {
      excusedByCode.set(e.code, [
        ...(excusedByCode.get(e.code) ?? []),
        Number(e.round_no),
      ]);
    }

    const guides = new Map<
      string,
      { email: string; fullName: string; phone: string | null }
    >();
    for (const a of assignments) {
      guides.set(a.email, {
        email: a.email,
        fullName: a.full_name,
        phone: a.phone,
      });
    }

    return {
      passengers: passengers.map((p, i) => ({
        row: i + 2,
        code: p.code,
        fullName: p.full_name,
        phone: p.phone,
        phoneRaw: null,
        busCode: p.bus_code,
        note: p.note,
        joining: p.is_joining,
        excusedRounds: (excusedByCode.get(p.code) ?? []).sort((a, b) => a - b),
      })),
      buses: buses.map((b, i) => ({
        row: i + 2,
        code: b.code,
        plate: b.plate,
        capacity: Number(b.capacity),
        note: b.note,
        driverName: b.driver_name,
        driverPhone: b.driver_phone,
      })),
      rounds: rounds.map((r, i) => ({
        row: i + 2,
        order: Number(r.round_no),
        name: r.title,
        startAt: new Date(r.scheduled_at).toISOString(),
        startAtRaw: null,
        note: r.note,
      })),
      guides: [...guides.values()].map((g, i) => ({
        row: i + 2,
        ...g,
        account: 'EXISTING' as const,
      })),
      assignments: assignments.map((a, i) => ({
        row: i + 2,
        busCode: a.bus_code,
        roundOrder: Number(a.round_no),
        guideEmail: a.email,
      })),
    };
  }
}
