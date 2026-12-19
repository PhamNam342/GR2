import type { INestApplication } from '@nestjs/common';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import type {
  AccountDetail,
  AccountListResponse,
  CreateAccountResponse,
} from '@tour/shared';
import { PasswordUtil } from '../src/common/utils/password.util.js';
import type { RedisService } from '../src/common/redis/redis.service.js';
import type { FakeMailService } from './helpers/fake-mail.service.js';
import {
  canConnectPostgres,
  resetTestDatabase,
  truncateAll,
} from './helpers/postgres.js';
import { createTripsTestApp } from './helpers/trips-app.js';

/**
 * Quản lý tài khoản + tự đổi / quên mật khẩu (modules/users/README.md)
 * trên PostgreSQL và Redis thật. Email được ghi lại bởi FakeMailService.
 */
const pgReady = await canConnectPostgres();
if (!pgReady)
  console.warn('⚠️  Bỏ qua users.int-spec.ts – chưa có PostgreSQL test');

describe.skipIf(!pgReady)('Tài khoản (users + auth mật khẩu)', () => {
  let app: INestApplication;
  let db: DataSource;
  let redis: RedisService;
  let mail: FakeMailService;
  let adminToken = '';
  let adminId = '';
  let guideId = '';

  const ADMIN = { email: 'admin@tour.vn', password: 'Admin@12345' };
  const GUIDE = { email: 'guide@tour.vn', password: 'Guide@12345' };

  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });

  const addUser = async (email: string, password: string, role: string) => {
    const [row] = (await db.query(
      `INSERT INTO users (email, password_hash, full_name, role_id, is_active)
       SELECT $1, $2, $3, role_id, true FROM roles WHERE code = $4
       RETURNING user_id`,
      [email, PasswordUtil.hash(password), email.split('@')[0], role],
    )) as { user_id: string }[];
    return row.user_id;
  };

  /** Đăng nhập kiểu app Guide (refresh token trong body) */
  const loginApp = async (email: string, password: string) =>
    (
      await http()
        .post('/api/auth/login')
        .set({ 'X-Client': 'guide-app', 'X-Platform': 'ios' })
        .send({ email, password })
        .expect(201)
    ).body as { accessToken: string; refreshToken?: string };

  const reauth = () =>
    http()
      .post('/api/auth/reauth')
      .set(as(adminToken))
      .send({ password: ADMIN.password })
      .expect(200);

  beforeAll(async () => {
    process.env.GOOGLE_SA_PRIVATE_KEY = generateKeyPairSync('rsa', {
      modulusLength: 2048,
    })
      .privateKey.export({ type: 'pkcs8', format: 'pem' })
      .toString();
    db = await resetTestDatabase();
    ({ app, redis, mail } = await createTripsTestApp());
  });

  afterAll(async () => {
    await app?.close();
    await db?.destroy();
  });

  beforeEach(async () => {
    await redis.getClient().flushdb();
    await truncateAll(db);
    mail.clear();
    adminId = await addUser(ADMIN.email, ADMIN.password, 'ADMIN');
    guideId = await addUser(GUIDE.email, GUIDE.password, 'GUIDE');
    adminToken = (
      await http()
        .post('/api/auth/login')
        .set('X-Client', 'admin-web')
        .send(ADMIN)
        .expect(201)
    ).body.accessToken;
  });

  describe('GET /api/users', () => {
    it('chỉ Admin; trả danh sách, số liệu, đăng nhập gần nhất', async () => {
      const guide = await loginApp(GUIDE.email, GUIDE.password);
      await http().get('/api/users').set(as(guide.accessToken)).expect(403);

      await addUser('moi@tour.vn', 'Moi@12345', 'GUIDE');
      const body = (
        await http().get('/api/users').set(as(adminToken)).expect(200)
      ).body as AccountListResponse;

      expect(body.total).toBe(3);
      expect(body.counts).toMatchObject({
        all: 3,
        admin: 1,
        guide: 2,
        locked: 0,
        neverLoggedIn: 1, // moi@ chưa đăng nhập; admin và guide vừa đăng nhập
      });
      const me = body.items.find((u) => u.email === ADMIN.email);
      expect(me?.isSelf).toBe(true);
      expect(me?.lastLoginAt).not.toBeNull();
      expect(
        body.items.find((u) => u.email === 'moi@tour.vn')?.lastLoginAt,
      ).toBeNull();
    });

    it('lọc theo vai trò, trạng thái, tìm kiếm và phân trang', async () => {
      await addUser('lan@tour.vn', 'Lan@12345', 'GUIDE');
      const get = async (qs: string) =>
        (await http().get(`/api/users?${qs}`).set(as(adminToken)).expect(200))
          .body as AccountListResponse;

      expect((await get('role=ADMIN')).items.map((u) => u.email)).toEqual([
        ADMIN.email,
      ]);
      expect((await get('status=never_logged_in')).total).toBe(2);
      expect((await get('q=LAN')).items.map((u) => u.email)).toEqual([
        'lan@tour.vn',
      ]);
      const page = await get('pageSize=2&page=2');
      expect(page.items).toHaveLength(1);
      expect(page.total).toBe(3);
    });
  });

  describe('POST /api/users', () => {
    it('tạo tài khoản, gửi mật khẩu qua email, đăng nhập được ngay', async () => {
      const res = (
        await http()
          .post('/api/users')
          .set(as(adminToken))
          .send({
            fullName: 'Trần Minh Đức',
            email: ' Duc.TM@Gmail.com ',
            phone: '0903 556 778',
            role: 'GUIDE',
          })
          .expect(201)
      ).body as CreateAccountResponse;

      expect(res.emailSent).toBe(true);
      expect(res.user).toMatchObject({
        email: 'duc.tm@gmail.com',
        phone: '0903556778',
        role: 'GUIDE',
        isActive: true,
        lastLoginAt: null,
      });
      const sent = mail.lastTo('duc.tm@gmail.com');
      expect(sent?.subject).toContain('Guide');
      const password = mail.passwordIn(sent);
      expect(password).toMatch(/^[A-Za-z0-9]{12}$/);

      await loginApp('duc.tm@gmail.com', password as string);
    });

    it('email trùng → 409 USER_EMAIL_EXISTS; dữ liệu sai → 400', async () => {
      const dup = await http()
        .post('/api/users')
        .set(as(adminToken))
        .send({ fullName: 'X', email: GUIDE.email, role: 'GUIDE' })
        .expect(409);
      expect(dup.body).toMatchObject({
        code: 'USER_EMAIL_EXISTS',
        locked: false,
      });

      const bad = await http()
        .post('/api/users')
        .set(as(adminToken))
        .send({
          fullName: '',
          email: 'khong-hop-le',
          phone: '123',
          role: 'BOSS',
        })
        .expect(400);
      expect(bad.body.code).toBe('USER_INVALID');
      expect(
        (bad.body.details as { field: string }[]).map((d) => d.field).sort(),
      ).toEqual(['email', 'fullName', 'phone', 'role']);
    });

    it('SMTP lỗi → vẫn tạo tài khoản, emailSent=false', async () => {
      mail.fail = true;
      const res = await http()
        .post('/api/users')
        .set(as(adminToken))
        .send({ fullName: 'Mai', email: 'mai@tour.vn', role: 'ADMIN' })
        .expect(201);
      expect(res.body.emailSent).toBe(false);
    });
  });

  describe('PATCH /api/users/:id', () => {
    it('sửa tên, SĐT; đổi email đăng xuất mọi thiết bị', async () => {
      const guide = await loginApp(GUIDE.email, GUIDE.password);
      const res = await http()
        .patch(`/api/users/${guideId}`)
        .set(as(adminToken))
        .send({ fullName: 'Nguyễn Thu Hà', phone: '+84987112334' })
        .expect(200);
      expect(res.body).toMatchObject({
        fullName: 'Nguyễn Thu Hà',
        phone: '0987112334',
      });
      // chỉ đổi tên → phiên còn
      await http()
        .post('/api/auth/refresh')
        .send({ refreshToken: guide.refreshToken })
        .expect(201);

      const again = await loginApp(GUIDE.email, GUIDE.password);
      await http()
        .patch(`/api/users/${guideId}`)
        .set(as(adminToken))
        .send({ email: 'ha.moi@tour.vn' })
        .expect(200);
      await http()
        .post('/api/auth/refresh')
        .send({ refreshToken: again.refreshToken })
        .expect(401);
    });

    it('không tự đổi vai trò của mình', async () => {
      const res = await http()
        .patch(`/api/users/${adminId}`)
        .set(as(adminToken))
        .send({ role: 'GUIDE' })
        .expect(409);
      expect(res.body.code).toBe('CANNOT_CHANGE_OWN_ROLE');
    });
  });

  describe('Khóa / mở khóa', () => {
    it('cần nhập lại mật khẩu; khóa xong không đăng nhập được, mở khóa dùng lại mật khẩu cũ', async () => {
      const noReauth = await http()
        .post(`/api/users/${guideId}/lock`)
        .set(as(adminToken))
        .expect(403);
      expect(noReauth.body.code).toBe('REAUTH_REQUIRED');

      await reauth();
      const locked = await http()
        .post(`/api/users/${guideId}/lock`)
        .set(as(adminToken))
        .expect(200);
      expect(locked.body.user.isActive).toBe(false);
      expect(locked.body.affectedAssignments).toEqual([]);

      const login = await http()
        .post('/api/auth/login')
        .send(GUIDE)
        .expect(401);
      expect(login.body.code).toBe('ACCOUNT_LOCKED');

      await http()
        .post(`/api/users/${guideId}/unlock`)
        .set(as(adminToken))
        .expect(200);
      await loginApp(GUIDE.email, GUIDE.password);
    });

    it('không tự khóa chính mình', async () => {
      await reauth();
      const res = await http()
        .post(`/api/users/${adminId}/lock`)
        .set(as(adminToken))
        .expect(409);
      expect(res.body.code).toBe('CANNOT_LOCK_SELF');
    });

    it('tài khoản khóa không nhận "gửi mật khẩu mới"', async () => {
      await reauth();
      await http()
        .post(`/api/users/${guideId}/lock`)
        .set(as(adminToken))
        .expect(200);
      const res = await http()
        .post(`/api/users/${guideId}/reset-password`)
        .set(as(adminToken))
        .send({})
        .expect(409);
      expect(res.body.code).toBe('ACCOUNT_LOCKED');
    });
  });

  describe('POST /api/users/:id/reset-password', () => {
    it('mật khẩu mới qua email, mật khẩu cũ hết hiệu lực; logoutAll đăng xuất mọi thiết bị', async () => {
      const guide = await loginApp(GUIDE.email, GUIDE.password);
      const res = await http()
        .post(`/api/users/${guideId}/reset-password`)
        .set(as(adminToken))
        .send({ logoutAll: true })
        .expect(200);
      expect(res.body.emailSent).toBe(true);

      const password = mail.passwordIn(mail.lastTo(GUIDE.email));
      expect(password).toBeTruthy();
      await http().post('/api/auth/login').send(GUIDE).expect(401);
      await loginApp(GUIDE.email, password as string);
      await http()
        .post('/api/auth/refresh')
        .send({ refreshToken: guide.refreshToken })
        .expect(401);
    });
  });

  describe('Thiết bị đang đăng nhập', () => {
    it('ghi client/platform; Admin đăng xuất từng thiết bị', async () => {
      const guide = await loginApp(GUIDE.email, GUIDE.password);
      const detail = (
        await http()
          .get(`/api/users/${guideId}`)
          .set(as(adminToken))
          .expect(200)
      ).body as AccountDetail;
      expect(detail.sessions).toHaveLength(1);
      expect(detail.sessions[0]).toMatchObject({
        client: 'guide-app',
        platform: 'ios',
      });

      await http()
        .delete(`/api/users/${guideId}/sessions/${detail.sessions[0].sid}`)
        .set(as(adminToken))
        .expect(204);
      await http()
        .post('/api/auth/refresh')
        .send({ refreshToken: guide.refreshToken })
        .expect(401);
      const after = (
        await http()
          .get(`/api/users/${guideId}/sessions`)
          .set(as(adminToken))
          .expect(200)
      ).body;
      expect(after).toEqual([]);
    });

    it('id lạ → 404', async () => {
      await http()
        .get(`/api/users/${randomUUID()}`)
        .set(as(adminToken))
        .expect(404);
      await http().get('/api/users/abc').set(as(adminToken)).expect(404);
    });
  });

  describe('POST /api/auth/change-password', () => {
    it('sai mật khẩu hiện tại → 400 WRONG_PASSWORD; yếu → 400 WEAK_PASSWORD', async () => {
      const guide = await loginApp(GUIDE.email, GUIDE.password);
      const wrong = await http()
        .post('/api/auth/change-password')
        .set(as(guide.accessToken))
        .send({ currentPassword: 'sai', newPassword: 'MoiMoi123' })
        .expect(400);
      expect(wrong.body.code).toBe('WRONG_PASSWORD');

      const weak = await http()
        .post('/api/auth/change-password')
        .set(as(guide.accessToken))
        .send({ currentPassword: GUIDE.password, newPassword: 'abc' })
        .expect(400);
      expect(weak.body.code).toBe('WEAK_PASSWORD');
    });

    it('đổi xong đăng nhập bằng mật khẩu mới; logoutOthers giữ thiết bị này', async () => {
      const other = await loginApp(GUIDE.email, GUIDE.password);
      const me = await loginApp(GUIDE.email, GUIDE.password);
      const res = await http()
        .post('/api/auth/change-password')
        .set(as(me.accessToken))
        .send({
          currentPassword: GUIDE.password,
          newPassword: 'MatKhauMoi2026',
          logoutOthers: true,
        })
        .expect(200);
      expect(res.body.loggedOutDevices).toBe(1);

      await http()
        .post('/api/auth/refresh')
        .send({ refreshToken: other.refreshToken })
        .expect(401);
      await http()
        .post('/api/auth/refresh')
        .send({ refreshToken: me.refreshToken })
        .expect(201);
      await http().post('/api/auth/login').send(GUIDE).expect(401);
      await loginApp(GUIDE.email, 'MatKhauMoi2026');
    });
  });

  describe('Quên mật khẩu', () => {
    const tokenIn = (text: string | undefined) =>
      /token=([A-Za-z0-9_-]+)/.exec(text ?? '')?.[1] ?? '';

    it('email không có trong hệ thống → cùng câu trả lời, không gửi gì', async () => {
      const res = await http()
        .post('/api/auth/forgot-password')
        .send({ email: 'khong-co@tour.vn' })
        .expect(202);
      expect(res.body.message).toContain('Nếu email này có trong hệ thống');
      expect(mail.sent).toHaveLength(0);
    });

    it('xác nhận qua email → mật khẩu mới, link dùng một lần, mật khẩu cũ vẫn dùng được trước khi xác nhận', async () => {
      await http()
        .post('/api/auth/forgot-password')
        .send({ email: GUIDE.email.toUpperCase() })
        .expect(202);
      const confirmMail = mail.lastTo(GUIDE.email);
      const token = tokenIn(confirmMail?.text);
      expect(token).not.toBe('');
      expect(confirmMail?.text).toContain('/quen-mat-khau/xac-nhan?token=');

      // Chưa xác nhận: mật khẩu cũ vẫn dùng được
      await loginApp(GUIDE.email, GUIDE.password);

      await http()
        .post('/api/auth/forgot-password/confirm')
        .send({ token })
        .expect(200);
      const password = mail.passwordIn(mail.lastTo(GUIDE.email));
      expect(password).toBeTruthy();
      await http().post('/api/auth/login').send(GUIDE).expect(401);
      await loginApp(GUIDE.email, password as string);

      const reused = await http()
        .post('/api/auth/forgot-password/confirm')
        .send({ token })
        .expect(400);
      expect(reused.body.code).toBe('TOKEN_INVALID');
    });

    it('quá 3 yêu cầu / giờ cho một email → không gửi thêm (vẫn 202)', async () => {
      for (let i = 0; i < 5; i++) {
        await http()
          .post('/api/auth/forgot-password')
          .send({ email: GUIDE.email })
          .expect(202);
      }
      expect(mail.sent).toHaveLength(3);
    });
  });
});
