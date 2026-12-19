import { randomUUID } from 'node:crypto';
import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import {
  TripKeys,
  type CreateTripResponse,
  type SheetIssue,
  type TripListItem,
  type TripListResponse,
  type TripListStatus,
} from '@tour/shared';
import { DataSource, EntityManager, type ObjectLiteral } from 'typeorm';
import { PasswordUtil } from '../../common/utils/password.util.js';
import { RedisService } from '../../common/redis/redis.service.js';
import {
  Round,
  RoundBusGuide,
  Trip,
  TripBus,
  TripPassenger,
  User,
} from '../../database/entities/index.js';
import { applyGuideAccounts } from '../sheets/sheet-validator.js';
import { normalizePlate } from '../sheets/sheet-text.util.js';
import {
  parseCreateTripBody,
  type ParsedCreateTrip,
} from './create-trip.schema.js';
import { generatePassword } from '../../common/utils/generated-password.util.js';
import type { MailConfig } from '../../config/mail.config.js';
import { MailService } from '../mail/mail.service.js';
import { accountCreatedMail } from '../mail/mail.templates.js';
import { TripSheetService } from './trip-sheet.service.js';
import {
  TripBodyInvalidException,
  TripConflictException,
  TripInvalidException,
} from './trip.exceptions.js';
import {
  hasErrors,
  toTripColumns,
  validateForCreate,
  validateTripInfo,
} from './trip-validation.js';
import { isUuid } from '../../common/utils/uuid.util.js';

/** Thời gian giữ kết quả theo Idempotency-Key (README mục 4) */
const IDEMPOTENCY_TTL_SEC = 24 * 3600;
/** Khóa "đang xử lý" – đủ dài cho Trip 2.000 khách, tự hết nếu server chết giữa chừng */
const IDEMPOTENCY_PENDING_TTL_SEC = 120;
const IDEMPOTENCY_KEY_RE = /^[A-Za-z0-9_-]{8,100}$/;
const INSERT_CHUNK = 500;

const REASON_NOT_JOINING = 'Không tham gia chuyến';
const REASON_EXCUSED_ROUND = 'Báo trước không tham gia Round này (Sheet)';

interface Actor {
  userId: string;
  /** Email Admin – được cấp quyền chỉnh sửa Sheet hệ thống tự tạo */
  email?: string;
  /** Tên Admin – ghi trong email gửi mật khẩu cho Guide mới */
  fullName?: string;
}

/** Guide vừa tạo trong transaction – mật khẩu gửi email SAU khi commit, không trả về client */
interface NewGuideAccount {
  email: string;
  fullName: string;
  password: string;
}

const LIST_STATUSES: readonly TripListStatus[] = [
  'DRAFT',
  'READY',
  'IN_PROGRESS',
  'COMPLETED',
  'CANCELLED',
];

/**
 * Lưu nháp / tạo Trip từ dữ liệu wizard (README module trips, docs/database.md mục 5).
 */
@Injectable()
export class TripsService {
  private readonly logger = new Logger(TripsService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly redis: RedisService,
    private readonly tripSheet: TripSheetService,
    private readonly mail: MailService,
    private readonly configService: ConfigService,
  ) {}

  /**
   * GET /api/trips – danh sách Trip cho trang Trips (lọc theo trạng thái, tìm theo tên/mã).
   * Nháp chưa ghi bảng con nên số khách / xe / Round đếm từ draft_data.
   */
  async list(params: {
    status?: string;
    q?: string;
  }): Promise<TripListResponse> {
    const status = LIST_STATUSES.includes(params.status as TripListStatus)
      ? (params.status as TripListStatus)
      : null;
    const q = params.q?.trim() ? `%${params.q.trim()}%` : null;

    const rows = (await this.dataSource.query(
      `
      SELECT t.trip_id, t.name, t.code, t.status,
             to_char(t.start_date, 'YYYY-MM-DD') AS start_date,
             to_char(t.end_date, 'YYYY-MM-DD') AS end_date,
             t.sheet_url, t.updated_at,
             CASE WHEN t.status = 'DRAFT'
               THEN COALESCE(jsonb_array_length(t.draft_data->'passengers'), 0)
               ELSE (SELECT count(*) FROM trip_passengers p WHERE p.trip_id = t.trip_id) END AS passengers,
             CASE WHEN t.status = 'DRAFT'
               THEN (SELECT count(*) FROM jsonb_array_elements(COALESCE(t.draft_data->'passengers', '[]'::jsonb)) x
                     WHERE COALESCE((x->>'joining')::boolean, true))
               ELSE (SELECT count(*) FROM trip_passengers p WHERE p.trip_id = t.trip_id AND p.is_joining) END AS joining,
             CASE WHEN t.status = 'DRAFT'
               THEN COALESCE(jsonb_array_length(t.draft_data->'buses'), 0)
               ELSE (SELECT count(*) FROM trip_buses b WHERE b.trip_id = t.trip_id) END AS buses,
             CASE WHEN t.status = 'DRAFT'
               THEN COALESCE(jsonb_array_length(t.draft_data->'rounds'), 0)
               ELSE (SELECT count(*) FROM rounds r WHERE r.trip_id = t.trip_id) END AS rounds,
             (SELECT count(*) FROM rounds r WHERE r.trip_id = t.trip_id AND r.status = 'CLOSED') AS rounds_closed,
             (SELECT min(r.round_no) FROM rounds r WHERE r.trip_id = t.trip_id AND r.status = 'OPENED') AS open_round
      FROM trips t
      WHERE ($1::trip_status IS NULL OR t.status = $1::trip_status)
        AND ($2::text IS NULL OR t.name ILIKE $2 OR t.code ILIKE $2)
      ORDER BY t.start_date DESC NULLS FIRST, t.created_at DESC
      LIMIT 200`,
      [status, q],
    )) as Array<Record<string, unknown>>;

    const countRows = (await this.dataSource.query(
      `SELECT status, count(*)::int AS n FROM trips GROUP BY status`,
    )) as Array<{ status: TripListStatus; n: number }>;
    const counts = Object.fromEntries(
      ['ALL', ...LIST_STATUSES].map((k) => [k, 0]),
    ) as TripListResponse['counts'];
    for (const c of countRows) {
      counts[c.status] = Number(c.n);
      counts.ALL += Number(c.n);
    }

    const items: TripListItem[] = rows.map((r) => ({
      tripId: String(r.trip_id),
      name: String(r.name),
      code: (r.code as string | null) ?? null,
      status: r.status as TripListStatus,
      startDate: (r.start_date as string | null) ?? null,
      endDate: (r.end_date as string | null) ?? null,
      sheetUrl: (r.sheet_url as string | null) ?? null,
      passengers: Number(r.passengers),
      joining: Number(r.joining),
      buses: Number(r.buses),
      rounds: Number(r.rounds),
      roundsClosed: Number(r.rounds_closed),
      openRound: r.open_round === null ? null : Number(r.open_round),
      updatedAt: new Date(r.updated_at as string).toISOString(),
    }));
    return { items, counts };
  }

  /** POST /api/trips/:id/sheet – tạo lại Google Sheet cho Trip nhập thủ công khi lần đầu lỗi */
  retrySheet(tripId: string, actor: Actor) {
    return this.tripSheet.provision(tripId, actor.email);
  }

  /** Tạo Trip; Trip nhập thủ công (không có link Sheet) thì tạo luôn Google Sheet */
  private async createReadyWithSheet(
    req: ParsedCreateTrip,
    actor: Actor,
    draftTripId?: string,
  ): Promise<CreateTripResponse> {
    const { newGuides = [], ...created } = await this.createReady(
      req,
      actor,
      draftTripId,
    );
    const result: CreateTripResponse = {
      ...created,
      createdGuides: await this.mailNewGuides(newGuides, actor),
    };
    if (req.trip.sheetUrl) return result;
    return {
      ...result,
      sheet: await this.tripSheet.provision(result.tripId, actor.email),
    };
  }

  /** POST /api/trips – status DRAFT: lưu nháp; READY: tạo Trip */
  async create(
    body: unknown,
    actor: Actor,
    idempotencyKey?: string,
  ): Promise<CreateTripResponse> {
    const req = this.parseBody(body);
    return this.withIdempotency(actor, idempotencyKey, () =>
      req.status === 'DRAFT'
        ? this.saveDraft(req, actor)
        : this.createReadyWithSheet(req, actor),
    );
  }

  /** PUT /api/trips/:id/draft – ghi đè dữ liệu nháp */
  async updateDraft(
    tripId: string,
    body: unknown,
    actor: Actor,
  ): Promise<CreateTripResponse> {
    const req = this.parseBody(body);
    return this.saveDraft({ ...req, status: 'DRAFT' }, actor, tripId);
  }

  /**
   * POST /api/trips/:id/publish – nháp → READY. Không gửi body thì dùng dữ liệu đã lưu
   * trong draft_data; gửi body thì dùng body (Admin vừa sửa ở bước 3).
   */
  async publish(
    tripId: string,
    body: unknown,
    actor: Actor,
  ): Promise<CreateTripResponse> {
    const draft = await this.findDraft(tripId);
    const source =
      body && typeof body === 'object' && Object.keys(body).length > 0
        ? body
        : draft.draftData;
    if (!source) {
      throw new TripInvalidException([
        {
          severity: 'ERROR',
          code: 'SHEET_TAB_EMPTY',
          message: 'Nháp chưa có dữ liệu Sheet',
        },
      ]);
    }
    const req = this.parseBody({ ...source, status: 'READY' });
    return this.createReadyWithSheet(req, actor, tripId);
  }

  /** GET /api/trips/:id/draft – mở lại nháp ở bước 3 */
  async getDraft(tripId: string) {
    const trip = await this.findDraft(tripId);
    return {
      tripId: trip.tripId,
      updatedAt: trip.updatedAt.toISOString(),
      data: trip.draftData,
    };
  }

  /** DELETE /api/trips/:id – chỉ xóa được nháp (docs/database.md mục 5.5) */
  async removeDraft(tripId: string): Promise<void> {
    await this.findDraft(tripId);
    await this.dataSource
      .getRepository(Trip)
      .delete({ tripId, status: 'DRAFT' });
  }

  // ---------------------------------------------------------------------------

  private parseBody(body: unknown): ParsedCreateTrip {
    const parsed = parseCreateTripBody(body);
    if (!parsed.ok) throw new TripBodyInvalidException(parsed.details);
    return parsed.value;
  }

  private async findDraft(tripId: string): Promise<Trip> {
    const trip = isUuid(tripId)
      ? await this.dataSource.getRepository(Trip).findOneBy({ tripId })
      : null;
    if (!trip) throw new NotFoundException(`Không tìm thấy Trip ${tripId}`);
    if (trip.status !== 'DRAFT') {
      throw new TripConflictException(
        'TRIP_NOT_DRAFT',
        `Trip ${trip.code ?? trip.name} đã được tạo (trạng thái ${trip.status}), không còn là nháp`,
      );
    }
    return trip;
  }

  /**
   * Chống tạo trùng khi bấm 2 lần / mạng gửi lại (README sheets mục 8).
   * Lần đầu: đặt "PENDING"; xong thì lưu kết quả (không có mật khẩu tạm) 24 giờ.
   */
  private async withIdempotency(
    actor: Actor,
    key: string | undefined,
    run: () => Promise<CreateTripResponse>,
  ): Promise<CreateTripResponse> {
    if (!key) return run();
    if (!IDEMPOTENCY_KEY_RE.test(key)) {
      throw new TripBodyInvalidException([
        {
          path: 'Idempotency-Key',
          message: 'Phải là chuỗi 8–100 ký tự [A-Za-z0-9_-]',
        },
      ]);
    }
    const redisKey = TripKeys.createIdempotency(actor.userId, key);
    const acquired = await this.redis.setIfAbsent(
      redisKey,
      'PENDING',
      IDEMPOTENCY_PENDING_TTL_SEC,
    );
    if (!acquired) {
      const previous = await this.redis.get(redisKey);
      if (previous && previous !== 'PENDING') {
        const saved = JSON.parse(previous) as CreateTripResponse;
        return { ...saved, replayed: true, createdGuides: [] };
      }
      throw new TripConflictException(
        'TRIP_REQUEST_IN_PROGRESS',
        'Yêu cầu tạo Trip này đang được xử lý, vui lòng đợi',
      );
    }

    try {
      const result = await run();
      const { createdGuides: _omit, ...stored } = result;
      await this.redis.set(
        redisKey,
        JSON.stringify({ ...stored, createdGuides: [] }),
        IDEMPOTENCY_TTL_SEC,
      );
      return result;
    } catch (err) {
      await this.redis.del(redisKey); // lỗi thì cho phép gửi lại cùng key
      throw err;
    }
  }

  /** Lưu nháp: MỘT dòng trips + draft_data, không ghi bảng khác (docs/database.md mục 5.1) */
  private async saveDraft(
    req: ParsedCreateTrip,
    actor: Actor,
    existingTripId?: string,
  ): Promise<CreateTripResponse> {
    const issues = validateTripInfo(req.trip, 'DRAFT');
    const cols = toTripColumns(req.trip);

    return this.dataSource
      .transaction(async (manager) => {
        if (existingTripId) await this.lockDraft(manager, existingTripId);
        issues.push(
          ...(await this.checkTripUnique(
            manager,
            cols.code,
            null,
            existingTripId,
          )),
        );
        if (hasErrors(issues)) throw new TripInvalidException(issues);

        const tripId = existingTripId ?? randomUUID();
        const values = {
          name: cols.name,
          code: cols.code,
          startDate: cols.startDate,
          endDate: cols.endDate,
          sheetUrl: cols.sheetUrl,
          // Nháp không giữ sheet_spreadsheet_id (UNIQUE) để một Sheet có thể có nhiều nháp
          sheetSpreadsheetId: null,
          status: 'DRAFT' as const,
          draftData: { ...req, status: 'DRAFT' as const },
        };
        await this.saveTripRow(manager, tripId, values, actor, existingTripId);

        this.logger.log(
          `Lưu nháp Trip ${tripId} (${req.passengers.length} khách)`,
        );
        return {
          tripId,
          status: 'DRAFT' as const,
          code: cols.code,
          createdGuides: [],
          reactivatedGuides: [],
        };
      })
      .catch((err) => this.mapUniqueViolation(err));
  }

  /** Tạo Trip READY trong MỘT transaction (docs/database.md mục 5.2) */
  private async createReady(
    req: ParsedCreateTrip,
    actor: Actor,
    draftTripId?: string,
  ): Promise<CreateTripResponse & { newGuides?: NewGuideAccount[] }> {
    // 1. Kiểm tra lại toàn bộ – không tin kết quả preview (dữ liệu nằm ở trình duyệt)
    const issues = validateForCreate(req);
    if (hasErrors(issues)) throw new TripInvalidException(issues);
    const cols = toTripColumns(req.trip);

    return this.dataSource
      .transaction(async (manager) => {
        if (draftTripId) await this.lockDraft(manager, draftTripId);
        const dbIssues = await this.checkTripUnique(
          manager,
          cols.code,
          cols.sheetSpreadsheetId,
          draftTripId,
        );

        // 2. Tài khoản Guide (khóa dòng users để 2 request song song không tạo trùng)
        const accounts = await this.prepareGuideAccounts(manager, req);
        dbIssues.push(...accounts.issues);
        if (hasErrors(dbIssues)) throw new TripInvalidException(dbIssues);
        const guide = await this.writeGuideAccounts(
          manager,
          req,
          accounts.existing,
        );

        // 3. Trip
        const tripId = draftTripId ?? randomUUID();
        await this.saveTripRow(
          manager,
          tripId,
          {
            ...cols,
            status: 'READY' as const,
            draftData: null,
          },
          actor,
          draftTripId,
        );

        // 4. Xe: danh mục buses (tìm/tạo theo biển số) → trip_buses
        const tripBusIdByCode = await this.writeBuses(manager, tripId, req);

        // 5. Khách
        const passengerRows = req.passengers.map((p) => ({
          tripPassengerId: randomUUID(),
          tripId,
          passengerCode: p.code,
          fullName: p.fullName,
          phone: p.phone,
          plannedTripBusId: p.busCode
            ? (tripBusIdByCode.get(p.busCode) ?? null)
            : null,
          isJoining: p.joining,
          note: p.note,
          sheetRow: p.row || null,
        }));
        await insertChunks(manager, TripPassenger, passengerRows);

        // 6. Round
        const roundIdByOrder = new Map<number, string>();
        const roundRows = req.rounds.map((r) => {
          const roundId = randomUUID();
          roundIdByOrder.set(r.order, roundId);
          return {
            roundId,
            tripId,
            roundNo: r.order,
            title: r.name,
            scheduledAt: new Date(r.startAt as string),
            note: r.note,
            status: 'DRAFT' as const,
          };
        });
        await insertChunks(manager, Round, roundRows);

        // 7. Phân công Guide theo Xe × Round (ô trống không có dòng)
        const assignmentRows = req.assignments.map((a) => ({
          roundId: roundIdByOrder.get(a.roundOrder) as string,
          tripBusId: tripBusIdByCode.get(a.busCode) as string,
          guideId: guide.userIdByEmail.get(a.guideEmail) as string,
        }));
        await insertChunks(manager, RoundBusGuide, assignmentRows);

        // 8. round_attendance: mỗi khách × mỗi Round một dòng (UNMARKED / EXCUSED)
        const excused = await this.writeAttendance(
          manager,
          tripId,
          req,
          passengerRows,
          roundIdByOrder,
        );

        const counts = {
          passengers: passengerRows.length,
          buses: tripBusIdByCode.size,
          rounds: roundRows.length,
          assignments: assignmentRows.length,
          attendanceRows: passengerRows.length * roundRows.length,
          excused,
        };
        this.logger.log(
          `Tạo Trip ${cols.code} (${tripId}): ${counts.passengers} khách, ${counts.buses} xe, ` +
            `${counts.rounds} Round, ${guide.created.length} Guide mới`,
        );
        return {
          tripId,
          status: 'READY' as const,
          code: cols.code,
          counts,
          createdGuides: [],
          newGuides: guide.created,
          reactivatedGuides: guide.reactivated,
        };
      })
      .catch((err) => this.mapUniqueViolation(err));
  }

  private async lockDraft(manager: EntityManager, tripId: string) {
    const rows: { status: string }[] = await manager.query(
      `SELECT status FROM trips WHERE trip_id = $1 FOR UPDATE`,
      [tripId],
    );
    if (rows.length === 0)
      throw new NotFoundException(`Không tìm thấy Trip ${tripId}`);
    if (rows[0].status !== 'DRAFT') {
      throw new TripConflictException(
        'TRIP_NOT_DRAFT',
        'Trip đã được tạo, không còn là nháp',
      );
    }
  }

  /** Mã Trip và Sheet không được trùng Trip khác (bỏ qua chính nháp đang publish) */
  private async checkTripUnique(
    manager: EntityManager,
    code: string | null,
    spreadsheetId: string | null,
    selfId?: string,
  ): Promise<SheetIssue[]> {
    const issues: SheetIssue[] = [];
    if (code) {
      const rows: { name: string; status: string }[] = await manager.query(
        `SELECT name, status FROM trips WHERE code = $1 AND trip_id IS DISTINCT FROM $2::uuid`,
        [code, selfId ?? null],
      );
      if (rows.length > 0) {
        issues.push({
          severity: 'ERROR',
          code: 'TRIP_CODE_DUPLICATE',
          tab: 'Thông tin Trip',
          column: 'Mã Trip',
          message: `Mã ${code} đã dùng cho ${rows[0].status === 'DRAFT' ? 'nháp' : 'Trip'} "${rows[0].name}"`,
        });
      }
    }
    if (spreadsheetId) {
      const rows: { code: string | null; name: string }[] = await manager.query(
        `SELECT code, name FROM trips WHERE sheet_spreadsheet_id = $1 AND trip_id IS DISTINCT FROM $2::uuid`,
        [spreadsheetId, selfId ?? null],
      );
      if (rows.length > 0) {
        issues.push({
          severity: 'ERROR',
          code: 'TRIP_SHEET_DUPLICATE',
          tab: 'Thông tin Trip',
          column: 'Link Sheet',
          message: `Sheet này đã dùng cho Trip ${rows[0].code ?? rows[0].name}. Mỗi Trip cần một Sheet riêng`,
        });
      }
    }
    return issues;
  }

  private async saveTripRow(
    manager: EntityManager,
    tripId: string,
    values: Partial<Trip>,
    actor: Actor,
    existingTripId?: string,
  ) {
    if (existingTripId) {
      await manager.update(
        Trip,
        { tripId },
        { ...values, updatedAt: new Date() },
      );
    } else {
      await manager.insert(Trip, {
        tripId,
        ...values,
        createdBy: actor.userId,
      });
    }
  }

  private async prepareGuideAccounts(
    manager: EntityManager,
    req: ParsedCreateTrip,
  ) {
    const emails = req.guides.map((g) => g.email);
    const rows: {
      user_id: string;
      email: string;
      is_active: boolean;
      role: string;
    }[] = emails.length
      ? await manager.query(
          `SELECT u.user_id, LOWER(u.email) AS email, u.is_active, r.code AS role
             FROM users u JOIN roles r ON r.role_id = u.role_id
            WHERE LOWER(u.email) = ANY($1::text[])
            FOR UPDATE OF u`,
          [emails],
        )
      : [];
    const existing = new Map(rows.map((r) => [r.email, r]));
    const issues = await applyGuideAccounts(req, async (email) => {
      const u = existing.get(email);
      return u ? { role: u.role, isActive: u.is_active } : null;
    });
    return { existing, issues };
  }

  /** Gửi email mật khẩu cho Guide vừa tạo (sau khi Trip đã ghi xong) */
  private async mailNewGuides(
    guides: NewGuideAccount[],
    actor: Actor,
  ): Promise<CreateTripResponse['createdGuides']> {
    const webUrl =
      this.configService.get<MailConfig>('mail')?.webUrl ??
      'http://localhost:5173';
    return Promise.all(
      guides.map(async (g) => ({
        email: g.email,
        fullName: g.fullName,
        emailSent: await this.mail.send(
          accountCreatedMail({
            to: g.email,
            fullName: g.fullName,
            role: 'GUIDE',
            password: g.password,
            createdBy: actor.fullName ?? null,
            webUrl,
          }),
        ),
      })),
    );
  }

  /** Tạo tài khoản Guide mới (mật khẩu gửi qua email) / mở lại tài khoản bị khóa (README sheets mục 9) */
  private async writeGuideAccounts(
    manager: EntityManager,
    req: ParsedCreateTrip,
    existing: Map<string, { user_id: string; is_active: boolean }>,
  ) {
    const userIdByEmail = new Map<string, string>();
    const created: NewGuideAccount[] = [];
    const reactivated: string[] = [];
    const roleRows: { role_id: number }[] = await manager.query(
      `SELECT role_id FROM roles WHERE code = 'GUIDE'`,
    );
    if (roleRows.length === 0)
      throw new Error('Thiếu role GUIDE trong bảng roles');
    const guideRoleId = roleRows[0].role_id;

    for (const g of req.guides) {
      const found = existing.get(g.email);
      if (found) {
        userIdByEmail.set(g.email, found.user_id);
        if (!found.is_active) {
          await manager.update(
            User,
            { userId: found.user_id },
            { isActive: true },
          );
          reactivated.push(g.email);
        }
        continue; // Không ghi đè họ tên người dùng đã tự sửa
      }
      const userId = randomUUID();
      const temporaryPassword = generatePassword();
      await manager.insert(User, {
        userId,
        email: g.email,
        passwordHash: PasswordUtil.hash(temporaryPassword),
        fullName: g.fullName,
        phone: g.phone,
        roleId: guideRoleId,
        isActive: true,
        mustChangePassword: false,
      });
      userIdByEmail.set(g.email, userId);
      created.push({
        email: g.email,
        fullName: g.fullName,
        password: temporaryPassword,
      });
    }
    return { userIdByEmail, created, reactivated };
  }

  /** buses: UPSERT theo biển số (cập nhật sức chứa), rồi trip_buses */
  private async writeBuses(
    manager: EntityManager,
    tripId: string,
    req: ParsedCreateTrip,
  ): Promise<Map<string, string>> {
    const plates = req.buses.map((b) => normalizePlate(b.plate) as string);
    const capacities = req.buses.map((b) => b.capacity as number);
    const rows: { bus_id: string; plate_number: string }[] =
      await manager.query(
        `INSERT INTO buses (plate_number, capacity)
       SELECT * FROM unnest($1::varchar[], $2::int[])
       ON CONFLICT (plate_number) DO UPDATE SET capacity = EXCLUDED.capacity
       RETURNING bus_id, plate_number`,
        [plates, capacities],
      );
    const busIdByPlate = new Map(rows.map((r) => [r.plate_number, r.bus_id]));

    const tripBusIdByCode = new Map<string, string>();
    const tripBusRows = req.buses.map((b, i) => {
      const tripBusId = randomUUID();
      tripBusIdByCode.set(b.code, tripBusId);
      return {
        tripBusId,
        tripId,
        busId: busIdByPlate.get(plates[i]) as string,
        busCode: b.code,
        note: b.note,
        driverName: b.driverName ?? null,
        driverPhone: b.driverPhone ?? null,
      };
    });
    await insertChunks(manager, TripBus, tripBusRows);
    return tripBusIdByCode;
  }

  /**
   * Tạo sẵn round_attendance cho mọi khách × mọi Round (docs/database.md mục 4.8, 5.2):
   * - khách không tham gia chuyến → EXCUSED ở mọi Round, lý do kèm ghi chú;
   * - cột "Không tham gia Round" → EXCUSED ở các Round đó;
   * - còn lại UNMARKED, xe = xe dự kiến.
   * Trả về số dòng EXCUSED.
   */
  private async writeAttendance(
    manager: EntityManager,
    tripId: string,
    req: ParsedCreateTrip,
    passengerRows: { tripPassengerId: string; passengerCode: string }[],
    roundIdByOrder: Map<number, string>,
  ): Promise<number> {
    await manager.query(
      `INSERT INTO round_attendance
         (round_id, trip_passenger_id, assigned_trip_bus_id, attendance_status, excuse_reason)
       SELECT r.round_id, tp.trip_passenger_id, tp.planned_trip_bus_id,
              CASE WHEN tp.is_joining THEN 'UNMARKED' ELSE 'EXCUSED' END::attendance_status,
              CASE WHEN tp.is_joining THEN NULL
                   ELSE LEFT($2 || COALESCE(' – ' || tp.note, ''), 255) END
         FROM rounds r
         JOIN trip_passengers tp ON tp.trip_id = r.trip_id
        WHERE r.trip_id = $1`,
      [tripId, REASON_NOT_JOINING],
    );

    const idByCode = new Map(
      passengerRows.map((p) => [p.passengerCode, p.tripPassengerId]),
    );
    const pairPassengers: string[] = [];
    const pairRounds: string[] = [];
    for (const p of req.passengers) {
      if (!p.joining) continue;
      for (const order of p.excusedRounds) {
        const roundId = roundIdByOrder.get(order);
        if (!roundId) continue; // đã chặn bằng PASSENGER_EXCUSED_ROUND_UNKNOWN
        pairPassengers.push(idByCode.get(p.code) as string);
        pairRounds.push(roundId);
      }
    }
    if (pairPassengers.length > 0) {
      await manager.query(
        `UPDATE round_attendance ra
            SET attendance_status = 'EXCUSED', excuse_reason = $3
           FROM unnest($1::uuid[], $2::uuid[]) AS x(passenger_id, round_id)
          WHERE ra.trip_passenger_id = x.passenger_id AND ra.round_id = x.round_id`,
        [pairPassengers, pairRounds, REASON_EXCUSED_ROUND],
      );
    }

    const [{ count }]: { count: string }[] = await manager.query(
      `SELECT COUNT(*) AS count FROM round_attendance ra
         JOIN rounds r ON r.round_id = ra.round_id
        WHERE r.trip_id = $1 AND ra.attendance_status = 'EXCUSED'`,
      [tripId],
    );
    return Number(count);
  }

  /** Hai request song song cùng mã Trip → một bên vi phạm UNIQUE → trả 422 như kiểm tra thường */
  private mapUniqueViolation(err: unknown): never {
    const e = err as { code?: string; constraint?: string };
    if (e?.code === '23505' && e.constraint === 'UQ_trips_code') {
      throw new TripInvalidException([
        {
          severity: 'ERROR',
          code: 'TRIP_CODE_DUPLICATE',
          tab: 'Thông tin Trip',
          column: 'Mã Trip',
          message: 'Mã Trip vừa được dùng cho Trip khác',
        },
      ]);
    }
    if (
      e?.code === '23505' &&
      e.constraint === 'UQ_trips_sheet_spreadsheet_id'
    ) {
      throw new TripInvalidException([
        {
          severity: 'ERROR',
          code: 'TRIP_SHEET_DUPLICATE',
          tab: 'Thông tin Trip',
          column: 'Link Sheet',
          message: 'Sheet này vừa được dùng cho Trip khác',
        },
      ]);
    }
    throw err;
  }
}

async function insertChunks<T extends ObjectLiteral>(
  manager: EntityManager,
  entity: new () => T,
  rows: Partial<T>[],
) {
  for (let i = 0; i < rows.length; i += INSERT_CHUNK) {
    await manager
      .createQueryBuilder()
      .insert()
      .into(entity)
      .values(rows.slice(i, i + INSERT_CHUNK) as never)
      .updateEntity(false)
      .execute();
  }
}
