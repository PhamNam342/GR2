import type { INestApplication } from '@nestjs/common';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import type {
  CreateTripRequest,
  CreateTripResponse,
  SheetIssue,
  TripListResponse,
  TripSheetResult,
} from '@tour/shared';
import { AppsScriptClient } from '../src/modules/sheets/apps-script.client.js';
import { GoogleSheetsClient } from '../src/modules/sheets/google-sheets.client.js';
import { PasswordUtil } from '../src/common/utils/password.util.js';
import type { RedisService } from '../src/common/redis/redis.service.js';
import {
  SAMPLE_SHEET_URL,
  sampleCreateTripRequest,
} from '../src/modules/trips/__fixtures__/create-trip-request.js';
import {
  canConnectPostgres,
  PG_TEST_URL,
  resetTestDatabase,
} from './helpers/postgres.js';
import { createTripsTestApp } from './helpers/trips-app.js';
import type { FakeMailService } from './helpers/fake-mail.service.js';

/**
 * POST /api/trips, nháp, publish trên PostgreSQL + Redis thật (README module trips mục 7).
 * Cần database PostgreSQL tên *_test; không kết nối được thì bỏ qua (trừ khi CI=true).
 */
const pgReady = await canConnectPostgres();
if (!pgReady) {
  const msg = `Không kết nối được PostgreSQL test (${PG_TEST_URL.replace(/:[^:@/]+@/, ':***@')})`;
  if (process.env.CI) throw new Error(msg);
  console.warn(`⚠️  Bỏ qua trips.int-spec.ts – ${msg}`);
}

const ADMIN = { email: 'admin@tour.vn', password: 'Admin@123' };
const GUIDE = { email: 'guide@tour.vn', password: 'Guide@123' };

describe.skipIf(!pgReady)('Trips API (HTTP + PostgreSQL)', () => {
  let app: INestApplication;
  let db: DataSource;
  let redis: RedisService;
  let mail: FakeMailService;
  let adminToken: string;
  let guideToken: string;

  const http = () => request(app.getHttpServer());
  const post = (
    path: string,
    body: object,
    headers: Record<string, string> = {},
  ) =>
    http()
      .post(path)
      .set('Authorization', `Bearer ${adminToken}`)
      .set(headers)
      .send(body);
  const count = async (sql: string, params: unknown[] = []) =>
    Number((await db.query(sql, params))[0].count);
  const login = async (email: string, password: string) =>
    (await http().post('/api/auth/login').send({ email, password }).expect(201))
      .body.accessToken as string;
  const addUser = async (
    email: string,
    password: string,
    role: 'ADMIN' | 'GUIDE',
    isActive = true,
  ) =>
    db.query(
      `INSERT INTO users (email, password_hash, full_name, role_id, is_active)
       SELECT $1, $2, $3, role_id, $5 FROM roles WHERE code = $4`,
      [email, PasswordUtil.hash(password), email.split('@')[0], role, isActive],
    );

  beforeAll(async () => {
    // Khóa RSA thật để ký JWT service account (Google giả không kiểm tra chữ ký)
    process.env.GOOGLE_SA_PRIVATE_KEY = generateKeyPairSync('rsa', {
      modulusLength: 2048,
    })
      .privateKey.export({ type: 'pkcs8', format: 'pem' })
      .toString();
    db = await resetTestDatabase();
    ({ app, redis, mail } = await createTripsTestApp());
    await redis.getClient().flushdb();
    await addUser(ADMIN.email, ADMIN.password, 'ADMIN');
    await addUser(GUIDE.email, GUIDE.password, 'GUIDE');
    adminToken = await login(ADMIN.email, ADMIN.password);
    guideToken = await login(GUIDE.email, GUIDE.password);
  });

  beforeEach(async () => {
    await db.query('TRUNCATE trips, buses CASCADE');
    await db.query(`DELETE FROM users WHERE email NOT IN ($1, $2)`, [
      ADMIN.email,
      GUIDE.email,
    ]);
    // Guide có sẵn: một đang hoạt động, một đang bị khóa
    await addUser('tran.minh@tour.vn', 'x', 'GUIDE');
    await addUser('le.lan@tour.vn', 'x', 'GUIDE', false);
  });

  afterAll(async () => {
    await app?.close();
    await db?.destroy();
  });

  /**
   * Google giả cho việc tạo Sheet: ghi lại các request; `failCreate` → Google trả 403 khi tạo file.
   * Trả về danh sách request để kiểm tra dữ liệu ghi vào Sheet.
   */
  const fakeGoogleWrite = (opts: { failCreate?: boolean } = {}) => {
    const calls: Array<{ url: URL; method: string; body: unknown }> = [];
    const client = app.get(GoogleSheetsClient);
    const json = (status: number, body: unknown) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' },
      });
    client.fetchImpl = async (input, init = {}) => {
      const url = new URL(String(input));
      const body =
        typeof init.body === 'string' && init.body.startsWith('{')
          ? (JSON.parse(init.body) as unknown)
          : init.body;
      calls.push({ url, method: init.method ?? 'GET', body });
      if (url.hostname === 'oauth2.googleapis.com')
        return json(200, { access_token: 'tok', expires_in: 3600 });
      if (url.pathname === '/v4/spreadsheets' && init.method === 'POST') {
        return opts.failCreate
          ? json(403, {
              error: { message: 'The caller does not have permission' },
            })
          : json(200, { spreadsheetId: 'NEW_SHEET_123' });
      }
      if (url.pathname.endsWith('/permissions')) return json(200, {});
      if (url.pathname.endsWith(':batchUpdate'))
        return json(200, {
          replies: [
            {},
            ...[1, 2, 3, 4].map((i) => ({
              addSheet: { properties: { sheetId: i } },
            })),
          ],
        });
      if (url.pathname.endsWith('/values:batchUpdate')) return json(200, {});
      return json(200, { sheets: [{ properties: { sheetId: 0 } }] });
    };
    return calls;
  };

  /** Trip nhập thủ công: cùng dữ liệu mẫu nhưng không có link Sheet */
  const manualRequest = (): CreateTripRequest => {
    const body = sampleCreateTripRequest();
    return { ...body, trip: { ...body.trip, sheetUrl: null } };
  };

  describe('Trip nhập thủ công – tự tạo Google Sheet', () => {
    it('tạo Trip xong thì tạo Sheet 5 tab, lưu link vào Trip, chia sẻ cho Admin', async () => {
      const calls = fakeGoogleWrite();
      const res = await post('/api/trips', manualRequest()).expect(201);
      const body = res.body as CreateTripResponse;

      expect(body.status).toBe('READY');
      expect(body.sheet).toEqual({
        status: 'CREATED',
        url: 'https://docs.google.com/spreadsheets/d/NEW_SHEET_123/edit',
      });
      const [trip] = await db.query(
        `SELECT sheet_url, sheet_spreadsheet_id FROM trips WHERE trip_id = $1`,
        [body.tripId],
      );
      expect(trip).toEqual({
        sheet_url: 'https://docs.google.com/spreadsheets/d/NEW_SHEET_123/edit',
        sheet_spreadsheet_id: 'NEW_SHEET_123',
      });

      const write = calls.find((c) =>
        c.url.pathname.endsWith('/values:batchUpdate'),
      );
      const data = (
        write?.body as { data: Array<{ range: string; values: string[][] }> }
      ).data;
      expect(data.map((d) => d.range)).toEqual([
        "'Hành khách'!A1",
        "'Xe'!A1",
        "'Round'!A1",
        "'Guide'!A1",
        "'Phân công'!A1",
      ]);
      // 10 khách + tiêu đề; SĐT giữ số 0 đầu
      expect(data[0].values).toHaveLength(11);
      expect(data[0].values[1][2]).toMatch(/^0\d{9}$/);
      // Ma trận Phân công: 3 xe × 3 Round
      expect(data[4].values[0]).toEqual([
        'Xe',
        'Round 1',
        'Round 2',
        'Round 3',
      ]);
      expect(data[4].values).toHaveLength(4);

      const share = calls.find((c) => c.url.pathname.endsWith('/permissions'));
      expect(share?.body).toMatchObject({
        role: 'writer',
        emailAddress: ADMIN.email,
      });
    });

    it('Google lỗi → Trip vẫn được tạo, sheet FAILED; Thử lại tạo được Sheet', async () => {
      fakeGoogleWrite({ failCreate: true });
      const res = await post('/api/trips', manualRequest()).expect(201);
      const body = res.body as CreateTripResponse;
      expect(body.status).toBe('READY');
      expect(body.sheet?.status).toBe('FAILED');
      expect(body.sheet?.message).toContain('403');
      expect(
        await count(
          `SELECT count(*) FROM trips WHERE status = 'READY' AND sheet_url IS NULL`,
        ),
      ).toBe(1);

      fakeGoogleWrite();
      const retry = await post(`/api/trips/${body.tripId}/sheet`, {}).expect(
        200,
      );
      expect((retry.body as TripSheetResult).status).toBe('CREATED');
      // Gọi lại khi đã có Sheet → trả link cũ, không tạo thêm
      const calls = fakeGoogleWrite();
      const again = await post(`/api/trips/${body.tripId}/sheet`, {}).expect(
        200,
      );
      expect(again.body).toEqual({
        status: 'CREATED',
        url: 'https://docs.google.com/spreadsheets/d/NEW_SHEET_123/edit',
      });
      expect(calls).toHaveLength(0);
    });

    it('có APPS_SCRIPT_WEBAPP_URL → tạo Sheet qua Apps Script (ký HMAC), chia sẻ Admin + service account', async () => {
      const script = app.get(AppsScriptClient);
      const sentBodies: Array<{ payload: string; signature: string }> = [];
      script.url =
        'https://script.google.com/macros/s/AKfycbx1234567890abcdefghij/exec';
      script.secret = 's'.repeat(40);
      script.fetchImpl = async (_input, init) => {
        sentBodies.push(
          JSON.parse(String(init?.body)) as {
            payload: string;
            signature: string;
          },
        );
        return new Response(
          JSON.stringify({
            ok: true,
            spreadsheetId: 'GS_SHEET_1',
            url: 'https://docs.google.com/spreadsheets/d/GS_SHEET_1/edit',
          }),
        );
      };
      const google = fakeGoogleWrite();
      try {
        const res = await post('/api/trips', manualRequest()).expect(201);
        const body = res.body as CreateTripResponse;
        expect(body.sheet).toEqual({
          status: 'CREATED',
          url: 'https://docs.google.com/spreadsheets/d/GS_SHEET_1/edit',
        });
        // Không gọi Google API trực tiếp
        expect(google).toHaveLength(0);

        expect(sentBodies).toHaveLength(1);
        const { payload, signature } = sentBodies[0];
        expect(signature).toBe(script.sign(payload));
        const sent = JSON.parse(payload) as {
          tripId: string;
          tabs: Array<{ title: string; values: string[][] }>;
          editors: string[];
        };
        expect(sent.tripId).toBe(body.tripId);
        expect(sent.tabs.map((t) => t.title)).toEqual([
          'Hành khách',
          'Xe',
          'Round',
          'Guide',
          'Phân công',
        ]);
        expect(sent.editors).toEqual([
          ADMIN.email,
          app.get(GoogleSheetsClient).serviceAccountEmail,
        ]);
        const [trip] = await db.query(
          `SELECT sheet_spreadsheet_id FROM trips WHERE trip_id = $1`,
          [body.tripId],
        );
        expect(trip.sheet_spreadsheet_id).toBe('GS_SHEET_1');
      } finally {
        script.url = '';
        script.secret = '';
      }
    });

    it('Trip nhập từ Sheet (có link) thì không tạo Sheet mới', async () => {
      const calls = fakeGoogleWrite();
      const res = await post('/api/trips', sampleCreateTripRequest()).expect(
        201,
      );
      expect((res.body as CreateTripResponse).sheet).toBeUndefined();
      expect(calls).toHaveLength(0);
    });

    it('Thử lại tạo Sheet cho nháp → 409; Trip không tồn tại → 404', async () => {
      const draft = await post('/api/trips', {
        ...manualRequest(),
        status: 'DRAFT',
      }).expect(201);
      const res = await post(
        `/api/trips/${draft.body.tripId}/sheet`,
        {},
      ).expect(409);
      expect(res.body.code).toBe('TRIP_NOT_READY');
      await post(`/api/trips/${randomUUID()}/sheet`, {}).expect(404);
    });
  });

  describe('GET /api/users', () => {
    it('chỉ Admin xem được danh sách tài khoản (để chọn Guide)', async () => {
      await http().get('/api/users').expect(401);
      await http()
        .get('/api/users')
        .set('Authorization', `Bearer ${guideToken}`)
        .expect(403);
      const res = await http()
        .get('/api/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      const guide = (
        res.body as { items: Array<Record<string, unknown>> }
      ).items.find((u) => u.email === 'tran.minh@tour.vn');
      expect(guide?.role).toBe('GUIDE');
      expect(guide).not.toHaveProperty('passwordHash');
    });
  });

  describe('GET /api/trips', () => {
    it('liệt kê Trip kèm số khách / xe / Round, đếm theo trạng thái, lọc và tìm kiếm', async () => {
      fakeGoogleWrite();
      await post('/api/trips', sampleCreateTripRequest()).expect(201);
      await post('/api/trips', {
        ...sampleCreateTripRequest('DRAFT'),
        trip: {
          name: 'Sapa nháp',
          code: 'SP-01',
          startDate: '',
          endDate: '',
          sheetUrl: null,
        },
      }).expect(201);

      const all = await http()
        .get('/api/trips')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      const list = all.body as TripListResponse;
      expect(list.counts).toMatchObject({ ALL: 2, READY: 1, DRAFT: 1 });
      const ready = list.items.find((i) => i.code === 'HL-T10');
      expect(ready).toMatchObject({
        status: 'READY',
        startDate: '2026-10-20',
        endDate: '2026-10-22',
        passengers: 10,
        joining: 9,
        buses: 3,
        rounds: 3,
        roundsClosed: 0,
        openRound: null,
      });
      // Nháp: đếm từ draft_data
      expect(list.items.find((i) => i.code === 'SP-01')).toMatchObject({
        status: 'DRAFT',
        passengers: 10,
        joining: 9,
        buses: 3,
      });

      const filtered = await http()
        .get('/api/trips?status=DRAFT')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      expect(
        (filtered.body as TripListResponse).items.map((i) => i.code),
      ).toEqual(['SP-01']);
      const searched = await http()
        .get('/api/trips?q=hạ long')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      expect(
        (searched.body as TripListResponse).items.map((i) => i.code),
      ).toEqual(['HL-T10']);
      await http()
        .get('/api/trips')
        .set('Authorization', `Bearer ${guideToken}`)
        .expect(403);
    });
  });

  describe('quyền và định dạng', () => {
    it('chưa đăng nhập → 401; Guide → 403', async () => {
      await http().post('/api/trips').send({}).expect(401);
      await http()
        .post('/api/trips')
        .set('Authorization', `Bearer ${guideToken}`)
        .send(sampleCreateTripRequest())
        .expect(403);
    });

    it('body sai hình dạng → 400 TRIP_BODY_INVALID kèm đường dẫn trường', async () => {
      const res = await post('/api/trips', {
        status: 'READY',
        trip: {},
      }).expect(400);
      expect(res.body.code).toBe('TRIP_BODY_INVALID');
      expect(res.body.details.map((d: { path: string }) => d.path)).toContain(
        'trip.name',
      );
    });
  });

  describe('lưu nháp (DRAFT)', () => {
    it('cho phép dữ liệu còn lỗi; chỉ ghi MỘT dòng trips, không tạo tài khoản', async () => {
      const body = sampleCreateTripRequest('DRAFT', (t) => {
        t['Hành khách'][2][0] = 'P001'; // trùng mã khách
      });
      body.trip.code = '';
      const res = await post('/api/trips', body).expect(201);
      const draft = res.body as CreateTripResponse;
      expect(draft).toMatchObject({
        status: 'DRAFT',
        code: null,
        createdGuides: [],
      });

      const [trip] = await db.query(
        `SELECT status, code, start_date::text, sheet_spreadsheet_id, draft_data FROM trips`,
      );
      expect(trip).toMatchObject({
        status: 'DRAFT',
        code: null,
        start_date: '2026-10-20',
        sheet_spreadsheet_id: null,
      });
      expect(trip.draft_data.passengers).toHaveLength(10);
      for (const table of [
        'trip_buses',
        'trip_passengers',
        'rounds',
        'round_attendance',
        'buses',
      ]) {
        expect(await count(`SELECT COUNT(*) FROM ${table}`)).toBe(0);
      }
      expect(await count(`SELECT COUNT(*) FROM users`)).toBe(4);
    });

    it('nháp vẫn cần tên Trip → 422', async () => {
      const body = sampleCreateTripRequest('DRAFT');
      body.trip.name = '  ';
      const res = await post('/api/trips', body).expect(422);
      expect(res.body.issues.map((i: SheetIssue) => i.code)).toEqual([
        'TRIP_NAME_EMPTY',
      ]);
    });

    it('mở lại, sửa, xóa nháp', async () => {
      const { tripId } = (
        await post('/api/trips', sampleCreateTripRequest('DRAFT')).expect(201)
      ).body as CreateTripResponse;

      const opened = await http()
        .get(`/api/trips/${tripId}/draft`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      expect(opened.body.data.trip.code).toBe('HL-T10');

      const edited = sampleCreateTripRequest('DRAFT');
      edited.trip.name = 'Hạ Long – sửa';
      await http()
        .put(`/api/trips/${tripId}/draft`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send(edited)
        .expect(200);
      expect((await db.query(`SELECT name FROM trips`))[0].name).toBe(
        'Hạ Long – sửa',
      );

      await http()
        .delete(`/api/trips/${tripId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(204);
      expect(await count(`SELECT COUNT(*) FROM trips`)).toBe(0);
    });
  });

  describe('tạo Trip (READY)', () => {
    it('ghi đủ 8 bảng trong một transaction, tạo sẵn round_attendance có EXCUSED', async () => {
      const res = await post('/api/trips', sampleCreateTripRequest()).expect(
        201,
      );
      const body = res.body as CreateTripResponse;

      expect(body).toMatchObject({
        status: 'READY',
        code: 'HL-T10',
        counts: {
          passengers: 10,
          buses: 3,
          rounds: 3,
          assignments: 9,
          attendanceRows: 30,
          // P010 cả 3 Round + P006 Round 2 + P008 Round 2, 3
          excused: 6,
        },
        reactivatedGuides: ['le.lan@tour.vn'],
      });
      // 7 Guide trong Sheet: tran.minh đã có, le.lan được mở lại → 5 tài khoản mới
      expect(body.createdGuides.map((g) => g.email).sort()).toEqual([
        'bui.thao@tour.vn',
        'do.quan@tour.vn',
        'nguyen.ha@tour.vn',
        'pham.hung@tour.vn',
        'vo.khanh@tour.vn',
      ]);

      const [trip] = await db.query(
        `SELECT status, draft_data, sheet_spreadsheet_id FROM trips WHERE trip_id = $1`,
        [body.tripId],
      );
      expect(trip).toEqual({
        status: 'READY',
        draft_data: null,
        sheet_spreadsheet_id: '1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789',
      });
      expect(
        (await db.query(`SELECT plate_number FROM buses ORDER BY 1`)).map(
          (r: { plate_number: string }) => r.plate_number,
        ),
      ).toEqual(['29B12345', '29B23456', '30A34567']);
      // Tài xế lưu theo xe trong Trip (cột tùy chọn của tab Xe)
      expect(
        await db.query(
          `SELECT bus_code, driver_name, driver_phone FROM trip_buses
            WHERE trip_id = $1 ORDER BY bus_code`,
          [body.tripId],
        ),
      ).toEqual([
        {
          bus_code: 'BUS01',
          driver_name: 'Phạm Văn Tài',
          driver_phone: '0912345678',
        },
        { bus_code: 'BUS02', driver_name: null, driver_phone: null },
        {
          bus_code: 'BUS03',
          driver_name: 'Đỗ Văn Hùng',
          driver_phone: '0988777666',
        },
      ]);

      // Thống kê theo Round đúng công thức docs/database.md mục 4.8
      const stats = await db.query(`
        SELECT r.round_no,
               COUNT(*)::int AS total,
               COUNT(*) FILTER (WHERE ra.attendance_status = 'EXCUSED')::int AS excused,
               COUNT(*) FILTER (WHERE ra.attendance_status = 'UNMARKED')::int AS unmarked
          FROM round_attendance ra JOIN rounds r USING (round_id)
         GROUP BY r.round_no ORDER BY r.round_no`);
      expect(stats).toEqual([
        { round_no: 1, total: 10, excused: 1, unmarked: 9 },
        { round_no: 2, total: 10, excused: 3, unmarked: 7 },
        { round_no: 3, total: 10, excused: 2, unmarked: 8 },
      ]);

      const reasons = await db.query(`
        SELECT tp.passenger_code, r.round_no, ra.excuse_reason, tb.bus_code
          FROM round_attendance ra
          JOIN trip_passengers tp USING (trip_passenger_id)
          JOIN rounds r USING (round_id)
          LEFT JOIN trip_buses tb ON tb.trip_bus_id = ra.assigned_trip_bus_id
         WHERE ra.attendance_status = 'EXCUSED' AND r.round_no = 2
         ORDER BY 1`);
      expect(reasons).toEqual([
        {
          passenger_code: 'P006',
          round_no: 2,
          excuse_reason: 'Báo trước không tham gia Round này (Sheet)',
          bus_code: 'BUS01',
        },
        {
          passenger_code: 'P008',
          round_no: 2,
          excuse_reason: 'Báo trước không tham gia Round này (Sheet)',
          bus_code: 'BUS02',
        },
        {
          passenger_code: 'P010',
          round_no: 2,
          excuse_reason: 'Không tham gia chuyến – Báo hủy',
          bus_code: 'BUS03',
        },
      ]);

      // Phân công: BUS02 Round 1 = le.lan
      const [slot] = await db.query(`
        SELECT u.email FROM round_bus_guides g
          JOIN rounds r USING (round_id) JOIN trip_buses tb USING (trip_bus_id)
          JOIN users u ON u.user_id = g.guide_id
         WHERE tb.bus_code = 'BUS02' AND r.round_no = 1`);
      expect(slot.email).toBe('le.lan@tour.vn');
    });

    it('tài khoản Guide mới: mật khẩu gửi qua email, không bắt đổi, đăng nhập được ngay', async () => {
      mail.clear();
      const body = (
        await post('/api/trips', sampleCreateTripRequest()).expect(201)
      ).body as CreateTripResponse;
      const created = body.createdGuides.find(
        (g) => g.email === 'vo.khanh@tour.vn',
      )!;

      const [user] = await db.query(
        `SELECT u.full_name, u.phone, u.must_change_password, u.is_active, r.code AS role
           FROM users u JOIN roles r USING (role_id) WHERE email = $1`,
        [created.email],
      );
      expect(user).toEqual({
        full_name: 'Võ Khánh',
        phone: '0911333333',
        must_change_password: false,
        is_active: true,
        role: 'GUIDE',
      });
      // Mật khẩu chỉ lưu dạng băm
      const [{ password_hash }] = await db.query(
        `SELECT password_hash FROM users WHERE email = $1`,
        [created.email],
      );
      expect(created.emailSent).toBe(true);
      expect(created).not.toHaveProperty('temporaryPassword');
      const password = mail.passwordIn(mail.lastTo(created.email)) as string;
      expect(password).toMatch(/^[A-Za-z0-9]{12}$/);
      expect(password_hash).not.toContain(password);
      await login(created.email, password);
    });

    it('còn lỗi → 422 kèm issues và KHÔNG ghi gì (kể cả tài khoản)', async () => {
      const body = sampleCreateTripRequest('READY', (t) => {
        t['Hành khách'][1][3] = ''; // P001 chưa có xe
        t['Hành khách'][2][6] = '9'; // P002 báo nghỉ Round 9 không tồn tại
      });
      body.guides.push({
        row: 9,
        email: ADMIN.email,
        fullName: 'Admin',
        phone: null,
        account: 'UNKNOWN',
      });

      const res = await post('/api/trips', body).expect(422);
      expect(res.body.code).toBe('TRIP_INVALID');
      const codes = (res.body.issues as SheetIssue[])
        .filter((i) => i.severity === 'ERROR')
        .map((i) => i.code);
      expect(codes).toEqual(
        expect.arrayContaining([
          'PASSENGER_BUS_EMPTY',
          'PASSENGER_EXCUSED_ROUND_UNKNOWN',
        ]),
      );
      expect(await count(`SELECT COUNT(*) FROM trips`)).toBe(0);
      expect(await count(`SELECT COUNT(*) FROM users`)).toBe(4);

      // Lỗi chỉ phát hiện được khi có database: email là Admin
      const onlyAdmin = sampleCreateTripRequest();
      onlyAdmin.guides[0].email = ADMIN.email;
      onlyAdmin.assignments = onlyAdmin.assignments.map((a) =>
        a.guideEmail === 'tran.minh@tour.vn'
          ? { ...a, guideEmail: ADMIN.email }
          : a,
      );
      const res2 = await post('/api/trips', onlyAdmin).expect(422);
      expect(res2.body.issues.map((i: SheetIssue) => i.code)).toContain(
        'GUIDE_EMAIL_IS_ADMIN',
      );
      expect(await count(`SELECT COUNT(*) FROM users`)).toBe(4);
      expect(await count(`SELECT COUNT(*) FROM buses`)).toBe(0);
    });

    it('trùng mã Trip / trùng Sheet → 422; xe dùng lại theo biển số, cập nhật sức chứa', async () => {
      await post('/api/trips', sampleCreateTripRequest()).expect(201);

      const sameCode = sampleCreateTripRequest();
      sameCode.trip.sheetUrl = null;
      const r1 = await post('/api/trips', sameCode).expect(422);
      expect(r1.body.issues.map((i: SheetIssue) => i.code)).toEqual([
        'TRIP_CODE_DUPLICATE',
      ]);

      const sameSheet = sampleCreateTripRequest();
      sameSheet.trip.code = 'HL-T11';
      const r2 = await post('/api/trips', sameSheet).expect(422);
      expect(r2.body.issues.map((i: SheetIssue) => i.code)).toEqual([
        'TRIP_SHEET_DUPLICATE',
      ]);

      const second = sampleCreateTripRequest('READY', (t) => {
        t['Xe'][1][1] = '29b 123 45'; // cùng xe BUS01, viết khác
        t['Xe'][1][2] = '50'; // sức chứa mới
      });
      second.trip.code = 'HL-T11';
      second.trip.sheetUrl = SAMPLE_SHEET_URL.replace('1AbC', '2XyZ');
      await post('/api/trips', second).expect(201);
      expect(await count(`SELECT COUNT(*) FROM buses`)).toBe(3);
      expect(await count(`SELECT COUNT(*) FROM trip_buses`)).toBe(6);
      expect(
        (
          await db.query(
            `SELECT capacity FROM buses WHERE plate_number = '29B12345'`,
          )
        )[0].capacity,
      ).toBe(50);
      // Lần 2 không tạo lại tài khoản Guide
      expect(await count(`SELECT COUNT(*) FROM users`)).toBe(4 + 5);
    });

    it('Idempotency-Key: gửi lại trả kết quả cũ (không kèm mật khẩu), không tạo trùng', async () => {
      const key = randomUUID();
      const first = (
        await post('/api/trips', sampleCreateTripRequest(), {
          'Idempotency-Key': key,
        }).expect(201)
      ).body as CreateTripResponse;
      const again = (
        await post('/api/trips', sampleCreateTripRequest(), {
          'Idempotency-Key': key,
        }).expect(201)
      ).body as CreateTripResponse;

      expect(first.createdGuides).toHaveLength(5);
      expect(again).toMatchObject({
        tripId: first.tripId,
        replayed: true,
        createdGuides: [],
      });
      expect(await count(`SELECT COUNT(*) FROM trips`)).toBe(1);
      const ttl = await redis
        .getClient()
        .ttl(`trip:create:{${await adminId()}}:${key}`);
      expect(ttl).toBeGreaterThan(3600);
    });

    it('lỗi 422 xóa khóa Idempotency → sửa xong gửi lại cùng key được', async () => {
      const key = randomUUID();
      const bad = sampleCreateTripRequest();
      bad.trip.code = '';
      await post('/api/trips', bad, { 'Idempotency-Key': key }).expect(422);
      await post('/api/trips', sampleCreateTripRequest(), {
        'Idempotency-Key': key,
      }).expect(201);
    });

    it('Trip lớn 2.000 khách (body > 100 KB) tạo được trong một request', async () => {
      const body = sampleCreateTripRequest();
      const many: CreateTripRequest['passengers'] = [];
      for (let i = 1; i <= 2000; i++) {
        many.push({
          row: i + 1,
          code: `K${String(i).padStart(4, '0')}`,
          fullName: `Khách số ${i}`,
          phone: null,
          phoneRaw: null,
          busCode: ['BUS01', 'BUS02', 'BUS03'][i % 3],
          note: null,
          joining: true,
          excusedRounds: i % 10 === 0 ? [3] : [],
        });
      }
      body.passengers = many;
      body.buses.forEach((b) => (b.capacity = 700));
      expect(JSON.stringify(body).length).toBeGreaterThan(100_000);

      const res = await post('/api/trips', body).expect(201);
      expect(res.body.counts).toMatchObject({
        passengers: 2000,
        attendanceRows: 6000,
        excused: 200,
      });
    });
  });

  describe('publish nháp', () => {
    it('nháp → READY bằng dữ liệu đã lưu; publish lần 2 / xóa Trip đã tạo → 409', async () => {
      const { tripId } = (
        await post('/api/trips', sampleCreateTripRequest('DRAFT')).expect(201)
      ).body as CreateTripResponse;

      const published = (
        await post(`/api/trips/${tripId}/publish`, {}).expect(201)
      ).body as CreateTripResponse;
      expect(published).toMatchObject({
        tripId,
        status: 'READY',
        counts: { excused: 6 },
      });
      expect(
        (await db.query(`SELECT status, draft_data FROM trips`))[0],
      ).toEqual({
        status: 'READY',
        draft_data: null,
      });

      const again = await post(`/api/trips/${tripId}/publish`, {}).expect(409);
      expect(again.body.code).toBe('TRIP_NOT_DRAFT');
      await http()
        .delete(`/api/trips/${tripId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(409);
    });

    it('nháp còn lỗi → publish 422, nháp giữ nguyên', async () => {
      const draft = sampleCreateTripRequest('DRAFT');
      draft.trip.code = '';
      const { tripId } = (await post('/api/trips', draft).expect(201))
        .body as CreateTripResponse;
      await post(`/api/trips/${tripId}/publish`, {}).expect(422);
      expect((await db.query(`SELECT status FROM trips`))[0].status).toBe(
        'DRAFT',
      );
    });

    it('Trip không tồn tại → 404', async () => {
      await post(`/api/trips/${randomUUID()}/publish`, {}).expect(404);
      await post(`/api/trips/khong-phai-uuid/publish`, {}).expect(404);
    });
  });

  const adminId = async () =>
    (
      await db.query(`SELECT user_id FROM users WHERE email = $1`, [
        ADMIN.email,
      ])
    )[0].user_id as string;
});
