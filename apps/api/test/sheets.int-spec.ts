import type { INestApplication } from '@nestjs/common';
import { generateKeyPairSync } from 'node:crypto';
import request from 'supertest';
import type { SheetPreviewResponse } from '@tour/shared';
import type { RedisService } from '../src/common/redis/redis.service.js';
import type { GoogleSheetsClient } from '../src/modules/sheets/google-sheets.client.js';
import {
  cloneTabs,
  SAMPLE_TITLE,
} from '../src/modules/sheets/__fixtures__/sample-sheet.js';
import { createAuthTestApp } from './helpers/auth-app.js';
import type { FakeUsersService } from './helpers/fake-users.service.js';

/**
 * POST /api/trips/sheet-preview qua HTTP: quyền Admin, lỗi link, kết quả preview,
 * trạng thái tài khoản Guide. Google được giả lập bằng fetchImpl; cần Redis (đăng nhập).
 */
const SHEET_URL =
  'https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789/edit';

describe('Sheets API (HTTP)', () => {
  let app: INestApplication;
  let users: FakeUsersService;
  let redis: RedisService;
  let sheetsClient: GoogleSheetsClient;
  let googleStatus = 200;

  const http = () => request(app.getHttpServer());
  const loginAs = async (email: string, password: string) =>
    (await http().post('/api/auth/login').send({ email, password }).expect(201))
      .body.accessToken as string;
  const preview = (token: string | null, body: object) => {
    const req = http().post('/api/trips/sheet-preview');
    if (token) req.set('Authorization', `Bearer ${token}`);
    return req.send(body);
  };

  beforeAll(async () => {
    process.env.GOOGLE_SA_PRIVATE_KEY = generateKeyPairSync('rsa', {
      modulusLength: 2048,
    })
      .privateKey.export({ type: 'pkcs8', format: 'pem' })
      .toString();
    ({ app, users, redis, sheetsClient } = await createAuthTestApp());
    users.add({ email: 'admin@tour.vn', password: 'Admin@123', role: 'ADMIN' });
    users.add({ email: 'guide@tour.vn', password: 'Guide@123', role: 'GUIDE' });
    // Guide đã có tài khoản trong hệ thống
    users.add({ email: 'tran.minh@tour.vn', password: 'x', role: 'GUIDE' });
    users.add({
      email: 'le.lan@tour.vn',
      password: 'x',
      role: 'GUIDE',
      isActive: false,
    });

    const tabs = cloneTabs();
    sheetsClient.fetchImpl = (async (input: string | URL | Request) => {
      const url = new URL(String(input));
      const reply = (status: number, body: unknown) =>
        new Response(JSON.stringify(body), {
          status,
          headers: { 'content-type': 'application/json' },
        });
      if (url.hostname === 'oauth2.googleapis.com')
        return reply(200, { access_token: 't', expires_in: 3600 });
      if (googleStatus !== 200)
        return reply(googleStatus, { error: { message: 'x' } });
      if (url.pathname.endsWith(':batchGet')) {
        const ranges = url.searchParams
          .getAll('ranges')
          .map((r) => r.replace(/^'|'$/g, ''));
        return reply(200, {
          valueRanges: ranges.map((r) => ({ values: tabs[r] })),
        });
      }
      return reply(200, {
        properties: { title: SAMPLE_TITLE },
        sheets: Object.keys(tabs).map((title) => ({ properties: { title } })),
      });
    }) as typeof fetch;
  });

  beforeEach(async () => {
    await redis.getClient().flushdb();
    googleStatus = 200;
  });

  afterAll(async () => {
    await app.close();
  });

  it('chưa đăng nhập → 401; Guide → 403', async () => {
    await preview(null, { sheetUrl: SHEET_URL }).expect(401);
    const guide = await loginAs('guide@tour.vn', 'Guide@123');
    await preview(guide, { sheetUrl: SHEET_URL }).expect(403);
  });

  it('Admin đọc Sheet → 200, đủ dữ liệu và trạng thái tài khoản Guide', async () => {
    const admin = await loginAs('admin@tour.vn', 'Admin@123');
    const res = await preview(admin, {
      sheetUrl: SHEET_URL,
      startDate: '20/10/2026',
      endDate: '22/10/2026',
    }).expect(200);
    const body = res.body as SheetPreviewResponse;

    expect(body.sheet.title).toBe(SAMPLE_TITLE);
    expect(body.summary).toMatchObject({
      passengers: 10,
      joining: 9,
      buses: 3,
      rounds: 3,
      guides: 7,
      errors: 0,
    });
    const account = Object.fromEntries(
      body.data.guides.map((g) => [g.email, g.account]),
    );
    expect(account['tran.minh@tour.vn']).toBe('EXISTING');
    expect(account['le.lan@tour.vn']).toBe('INACTIVE');
    expect(account['do.quan@tour.vn']).toBe('WILL_CREATE');
    expect(body.issues.map((i) => i.code)).toEqual(
      expect.arrayContaining([
        'PASSENGER_NOT_JOINING',
        'GUIDE_INACTIVE',
        'GUIDE_WILL_BE_CREATED',
      ]),
    );
  });

  it('Round ngoài ngày Trip → có lỗi trong kết quả (vẫn 200)', async () => {
    const admin = await loginAs('admin@tour.vn', 'Admin@123');
    const res = await preview(admin, {
      sheetUrl: SHEET_URL,
      startDate: '21/10/2026',
      endDate: '22/10/2026',
    }).expect(200);
    expect(res.body.summary.errors).toBe(2);
    expect(res.body.issues[0].code).toBe('ROUND_OUT_OF_TRIP');
  });

  it('link không phải Google Sheet → 422 SHEET_URL_INVALID, không gọi Google', async () => {
    const admin = await loginAs('admin@tour.vn', 'Admin@123');
    const res = await preview(admin, {
      sheetUrl: 'https://example.com/a',
    }).expect(422);
    expect(res.body.code).toBe('SHEET_URL_INVALID');
  });

  it('Sheet chưa chia sẻ cho service account → 422 kèm email cần chia sẻ', async () => {
    const admin = await loginAs('admin@tour.vn', 'Admin@123');
    googleStatus = 403;
    const res = await preview(admin, { sheetUrl: SHEET_URL }).expect(422);
    expect(res.body.code).toBe('SHEET_NOT_SHARED');
    expect(res.body.message).toContain(
      'tour-sheet-reader@test.iam.gserviceaccount.com',
    );
  });

  it('GET /trips/sheet-service-account trả email để hướng dẫn Admin', async () => {
    const admin = await loginAs('admin@tour.vn', 'Admin@123');
    const res = await http()
      .get('/api/trips/sheet-service-account')
      .set('Authorization', `Bearer ${admin}`)
      .expect(200);
    expect(res.body).toEqual({
      email: 'tour-sheet-reader@test.iam.gserviceaccount.com',
    });
  });

  it('rate limit sheet:preview: 10 lần/phút/Admin', async () => {
    const admin = await loginAs('admin@tour.vn', 'Admin@123');
    for (let i = 0; i < 10; i++)
      await preview(admin, { sheetUrl: SHEET_URL }).expect(200);
    await preview(admin, { sheetUrl: SHEET_URL }).expect(429);
  });
});
