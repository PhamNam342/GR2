import type { INestApplication } from '@nestjs/common';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import type { BusListItem, BusListResponse } from '@tour/shared';
import { PasswordUtil } from '../src/common/utils/password.util.js';
import { CloudinaryImageStorage } from '../src/modules/buses/image-storage.js';
import type { RedisService } from '../src/common/redis/redis.service.js';
import {
  canConnectPostgres,
  PG_TEST_URL,
  resetTestDatabase,
} from './helpers/postgres.js';
import { createTripsTestApp } from './helpers/trips-app.js';

/** Danh mục xe + ảnh xe: GET /api/buses, POST/DELETE /api/buses/:id/image, file tĩnh /api/uploads */
const pgReady = await canConnectPostgres();
if (!pgReady) {
  const msg = `Không kết nối được PostgreSQL test (${PG_TEST_URL.replace(/:[^:@/]+@/, ':***@')})`;
  if (process.env.CI) throw new Error(msg);
  console.warn(`⚠️  Bỏ qua buses.int-spec.ts – ${msg}`);
}

const ADMIN = { email: 'admin@tour.vn', password: 'Admin@123' };
const GUIDE = { email: 'guide@tour.vn', password: 'Guide@123' };

// PNG 1×1 hợp lệ, JPEG / WebP chỉ cần phần đầu file đúng
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);
const JPEG = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
  Buffer.alloc(64),
]);

describe.skipIf(!pgReady)('Buses API (ảnh xe)', () => {
  let app: INestApplication;
  let db: DataSource;
  let redis: RedisService;
  let adminToken: string;
  let guideToken: string;
  let busId: string;
  let otherBusId: string;
  const dir = mkdtempSync(join(tmpdir(), 'tour-uploads-'));

  const http = () => request(app.getHttpServer());
  const login = async (email: string, password: string) =>
    (await http().post('/api/auth/login').send({ email, password }).expect(201))
      .body.accessToken as string;
  const files = () =>
    existsSync(join(dir, 'buses')) ? readdirSync(join(dir, 'buses')) : [];

  beforeAll(async () => {
    process.env.UPLOAD_DIR = dir;
    db = await resetTestDatabase();
    ({ app, redis } = await createTripsTestApp());
    await redis.getClient().flushdb();
    for (const [u, role] of [
      [ADMIN, 'ADMIN'],
      [GUIDE, 'GUIDE'],
    ] as const) {
      await db.query(
        `INSERT INTO users (email, password_hash, full_name, role_id)
         SELECT $1, $2, $3, role_id FROM roles WHERE code = $4`,
        [u.email, PasswordUtil.hash(u.password), u.email.split('@')[0], role],
      );
    }
    adminToken = await login(ADMIN.email, ADMIN.password);
    guideToken = await login(GUIDE.email, GUIDE.password);

    [{ bus_id: busId }] = await db.query(
      `INSERT INTO buses (plate_number, capacity) VALUES ('29B12345', 45) RETURNING bus_id`,
    );
    [{ bus_id: otherBusId }] = await db.query(
      `INSERT INTO buses (plate_number, capacity) VALUES ('30A99999', 29) RETURNING bus_id`,
    );
    const [{ trip_id: tripId }] = await db.query(
      `INSERT INTO trips (name, created_by)
       SELECT 'Hà Nội – Hạ Long', user_id FROM users WHERE email = $1 RETURNING trip_id`,
      [ADMIN.email],
    );
    await db.query(
      `INSERT INTO trip_buses (trip_id, bus_id, bus_code) VALUES ($1, $2, 'BUS01')`,
      [tripId, busId],
    );
  });

  afterAll(async () => {
    await app?.close();
    await db?.destroy();
    rmSync(dir, { recursive: true, force: true });
    delete process.env.UPLOAD_DIR;
  });

  it('danh sách xe kèm Trip đã dùng; tìm theo biển số và mã xe; chỉ Admin', async () => {
    const res = await http()
      .get('/api/buses')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const body = res.body as BusListResponse;
    expect(body.counts).toEqual({ total: 2, withImage: 0, inActiveTrips: 0 });
    const bus = body.items.find((b) => b.busId === busId)!;
    expect(bus).toMatchObject({
      plate: '29B12345',
      capacity: 45,
      imageUrl: null,
    });
    expect(bus.trips).toEqual([
      expect.objectContaining({
        busCode: 'BUS01',
        name: 'Hà Nội – Hạ Long',
        status: 'DRAFT',
      }),
    ]);

    const q = async (term: string) =>
      (
        (
          await http()
            .get('/api/buses')
            .query({ q: term })
            .set('Authorization', `Bearer ${adminToken}`)
            .expect(200)
        ).body as BusListResponse
      ).items.map((b) => b.plate);
    expect(await q('29b-123')).toEqual(['29B12345']);
    expect(await q('bus01')).toEqual(['29B12345']);
    expect(await q('30A')).toEqual(['30A99999']);

    await http()
      .get('/api/buses')
      .set('Authorization', `Bearer ${guideToken}`)
      .expect(403);
    await http().get('/api/buses').expect(401);
  });

  it('tải ảnh → lưu file, cập nhật image_url, phục vụ qua /api/uploads; đổi ảnh xóa file cũ', async () => {
    const up = await http()
      .post(`/api/buses/${busId}/image`)
      .set('Authorization', `Bearer ${adminToken}`)
      .attach('image', PNG, { filename: 'xe.png', contentType: 'image/png' })
      .expect(201);
    const first = (up.body as BusListItem).imageUrl!;
    expect(first).toMatch(
      new RegExp(`^/api/uploads/buses/${busId}-[0-9a-f]{12}\\.png$`),
    );
    expect(files()).toHaveLength(1);

    const img = await http().get(first).expect(200);
    expect(img.headers['content-type']).toBe('image/png');
    expect(img.headers['cache-control']).toContain('immutable');
    expect(img.headers['x-content-type-options']).toBe('nosniff');

    // Chi tiết Trip dùng xe này cũng thấy ảnh (cùng bus_id)
    const [{ image_url }] = await db.query(
      `SELECT image_url FROM buses WHERE bus_id = $1`,
      [busId],
    );
    expect(image_url).toBe(first);

    // Đổi ảnh (JPEG, tên file trình duyệt gửi sai đuôi) → định dạng theo nội dung, file cũ bị xóa
    const again = await http()
      .post(`/api/buses/${busId}/image`)
      .set('Authorization', `Bearer ${adminToken}`)
      .attach('image', JPEG, { filename: 'anh.png', contentType: 'image/png' })
      .expect(201);
    const second = (again.body as BusListItem).imageUrl!;
    expect(second).toMatch(/\.jpg$/);
    expect(files()).toEqual([second.split('/').pop()]);
    await http().get(first).expect(404);

    const list = (
      await http()
        .get('/api/buses')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200)
    ).body as BusListResponse;
    expect(list.counts.withImage).toBe(1);

    // Xóa ảnh
    const del = await http()
      .delete(`/api/buses/${busId}/image`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect((del.body as BusListItem).imageUrl).toBeNull();
    expect(files()).toEqual([]);
  });

  it('từ chối: không phải ảnh, thiếu file, quá 5 MB, xe không tồn tại, Guide', async () => {
    const post = (id: string, token = adminToken) =>
      http()
        .post(`/api/buses/${id}/image`)
        .set('Authorization', `Bearer ${token}`);

    const notImage = await post(otherBusId)
      .attach('image', Buffer.from('<svg onload="alert(1)"/>'), {
        filename: 'x.png',
        contentType: 'image/png',
      })
      .expect(400);
    expect(notImage.body.code).toBe('BUS_IMAGE_TYPE');

    const missing = await post(otherBusId).field('x', '1').expect(400);
    expect(missing.body.code).toBe('BUS_IMAGE_MISSING');

    await post(otherBusId)
      .attach(
        'image',
        Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]),
        'big.png',
      )
      .expect(413);

    await post('00000000-0000-4000-8000-000000000000')
      .attach('image', PNG, 'a.png')
      .expect(404);
    await post('khong-phai-uuid').attach('image', PNG, 'a.png').expect(404);
    await post(otherBusId, guideToken)
      .attach('image', PNG, 'a.png')
      .expect(403);

    expect(files()).toEqual([]);
    // Đường dẫn vượt thư mục bị chặn (express static trả 403)
    const escape = await http().get(
      '/api/uploads/buses/%2e%2e/%2e%2e/etc/passwd',
    );
    expect([403, 404]).toContain(escape.status);
  });
});

/** Cùng API nhưng lưu ảnh trên Cloudinary (giả lập HTTP, không gọi Cloudinary thật) */
describe.skipIf(!pgReady)('Buses API – lưu ảnh trên Cloudinary', () => {
  let app: INestApplication;
  let db: DataSource;
  let token: string;
  let busId: string;
  const calls: Array<{ action: string; publicId: string }> = [];
  let failNext = false;
  const dir = mkdtempSync(join(tmpdir(), 'tour-uploads-'));
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    process.env.UPLOAD_DIR = dir;
    process.env.CLOUDINARY_URL = 'cloudinary://123456:secret@demo';
    process.env.CLOUDINARY_FOLDER = 'tour/buses';
    db = await resetTestDatabase();
    const created = await createTripsTestApp();
    app = created.app;
    await created.redis.getClient().flushdb();
    const cloud = app.get(CloudinaryImageStorage);
    cloud.fetchImpl = async (url, init) => {
      const form = init!.body as FormData;
      const action = (url as string).split('/').pop()!;
      const publicId = form.get('public_id') as string;
      calls.push({ action, publicId });
      if (failNext) {
        failNext = false;
        return Response.json(
          { error: { message: 'Invalid Signature' } },
          { status: 401 },
        );
      }
      return Response.json(
        action === 'upload'
          ? {
              secure_url: `https://res.cloudinary.com/demo/image/upload/v1700000000/${publicId}.png`,
            }
          : { result: 'ok' },
      );
    };
    await db.query(
      `INSERT INTO users (email, password_hash, full_name, role_id)
       SELECT $1, $2, 'Admin', role_id FROM roles WHERE code = 'ADMIN'`,
      [ADMIN.email, PasswordUtil.hash(ADMIN.password)],
    );
    token = (await http().post('/api/auth/login').send(ADMIN).expect(201)).body
      .accessToken as string;
    [{ bus_id: busId }] = await db.query(
      `INSERT INTO buses (plate_number, capacity) VALUES ('29B12345', 45) RETURNING bus_id`,
    );
  });

  afterAll(async () => {
    await app?.close();
    await db?.destroy();
    rmSync(dir, { recursive: true, force: true });
    delete process.env.UPLOAD_DIR;
    delete process.env.CLOUDINARY_URL;
    delete process.env.CLOUDINARY_FOLDER;
  });

  const upload = () =>
    http()
      .post(`/api/buses/${busId}/image`)
      .set('Authorization', `Bearer ${token}`)
      .attach('image', PNG, 'xe.png');
  const imageUrl = async () =>
    (
      await db.query(`SELECT image_url FROM buses WHERE bus_id = $1`, [busId])
    )[0].image_url as string | null;

  it('tải ảnh lên Cloudinary, lưu secure_url; đổi ảnh xóa ảnh cũ; không ghi đĩa', async () => {
    const first = ((await upload().expect(201)).body as BusListItem).imageUrl!;
    expect(first).toMatch(
      new RegExp(
        `^https://res\\.cloudinary\\.com/demo/image/upload/v\\d+/tour/buses/${busId}-[0-9a-f]{12}\\.png$`,
      ),
    );
    expect(await imageUrl()).toBe(first);

    const second = ((await upload().expect(201)).body as BusListItem).imageUrl!;
    expect(second).not.toBe(first);
    const oldId = first
      .replace(/^.*\/upload\/v\d+\//, '')
      .replace(/\.png$/, '');
    expect(calls.at(-1)).toEqual({ action: 'destroy', publicId: oldId });

    await http()
      .delete(`/api/buses/${busId}/image`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(await imageUrl()).toBeNull();
    expect(calls.at(-1)?.action).toBe('destroy');
    expect(existsSync(join(dir, 'buses'))).toBe(false);
  });

  it('Cloudinary lỗi → 503, ảnh đang có giữ nguyên', async () => {
    const current = ((await upload().expect(201)).body as BusListItem).imageUrl;
    failNext = true;
    const res = await upload().expect(503);
    expect(res.body.code).toBe('IMAGE_STORAGE_FAILED');
    expect(await imageUrl()).toBe(current);
  });
});
