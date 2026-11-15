import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { JwtService } from '@nestjs/jwt';
import type { RedisService } from '../src/common/redis/redis.service.js';
import type { TokenStoreService } from '../src/modules/auth/token-store.service.js';
import { createAuthTestApp } from './helpers/auth-app.js';
import type { FakeUsersService } from './helpers/fake-users.service.js';
import { sleep } from './helpers/redis.js';

/**
 * Kiểm thử luồng HTTP của module auth + rate limit với Redis thật, không cần PostgreSQL.
 * Tương ứng modules/auth/README.md mục 9 và common/rate-limit/README.md mục 11.
 */
describe('Auth API (HTTP + Redis)', () => {
  let app: INestApplication;
  let users: FakeUsersService;
  let redis: RedisService;
  let tokenStore: TokenStoreService;

  const GUIDE = { email: 'guide@tour.vn', password: 'Guide@123' };
  const ADMIN = { email: 'admin@tour.vn', password: 'Admin@123' };
  let guideId: string;

  const http = () => request(app.getHttpServer());
  const login = (cred: { email: string; password: string }, ip = '10.0.0.1') =>
    http().post('/api/auth/login').set('X-Forwarded-For', ip).send(cred);
  const refresh = (refreshToken: string) =>
    http().post('/api/auth/refresh').send({ refreshToken });
  const me = (accessToken: string) =>
    http().get('/api/auth/me').set('Authorization', `Bearer ${accessToken}`);

  const getCookie = (res: request.Response, name: string) => {
    const raw = res.headers['set-cookie'] as unknown as string[] | undefined;
    return raw?.find((c) => c.startsWith(`${name}=`));
  };

  beforeAll(async () => {
    ({ app, users, redis, tokenStore } = await createAuthTestApp());
    guideId = users.add({ ...GUIDE, role: 'GUIDE' }).userId;
    users.add({ ...ADMIN, role: 'ADMIN' });
    users.add({
      email: 'locked@tour.vn',
      password: 'Locked@123',
      role: 'GUIDE',
      isActive: false,
    });
  });

  beforeEach(async () => {
    await redis.getClient().flushdb();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('Đăng nhập và làm mới', () => {
    it('Guide đăng nhập nhận cả access và refresh token trong body', async () => {
      const res = await login(GUIDE).expect(201);
      expect(res.body.accessToken).toBeTypeOf('string');
      expect(res.body.refreshToken).toBeTypeOf('string');
      expect(res.body.user.role).toBe('GUIDE');
      expect(res.body.refreshTtlSec).toBeUndefined();

      const profile = await me(res.body.accessToken).expect(200);
      expect(profile.body.sid).toBeTypeOf('string');
      expect(profile.body.jti).toBeTypeOf('string');
    });

    it('sai mật khẩu → 401', async () => {
      await login({ ...GUIDE, password: 'sai' }).expect(401);
    });

    it('tài khoản bị khóa → 401 (chỉ báo khi mật khẩu đúng)', async () => {
      const res = await login({
        email: 'locked@tour.vn',
        password: 'Locked@123',
      }).expect(401);
      expect(res.body.message).toContain('khóa');
    });

    it('refresh cấp cặp token mới (xoay vòng)', async () => {
      const first = (await login(GUIDE)).body;
      const second = (await refresh(first.refreshToken).expect(201)).body;

      expect(second.refreshToken).not.toBe(first.refreshToken);
      expect(second.accessToken).not.toBe(first.accessToken);
      await me(second.accessToken).expect(200);
    });

    it('gửi lại refresh cũ trong thời gian ân hạn → nhận đúng cặp token lần trước', async () => {
      const first = (await login(GUIDE)).body;
      const second = (await refresh(first.refreshToken).expect(201)).body;
      const retry = (await refresh(first.refreshToken).expect(201)).body;

      expect(retry.accessToken).toBe(second.accessToken);
      expect(retry.refreshToken).toBe(second.refreshToken);
    });

    it('dùng lại refresh cũ sau thời gian ân hạn → 401 và hủy cả phiên', async () => {
      const first = (await login(GUIDE)).body;
      const second = (await refresh(first.refreshToken).expect(201)).body;
      await sleep(1100);

      await refresh(first.refreshToken).expect(401);
      // refresh token mới nhất cũng bị vô hiệu
      await refresh(second.refreshToken).expect(401);
    });

    it('refresh token giả mạo hoặc thiếu → 401', async () => {
      await refresh('abc.def.ghi').expect(401);
      await http().post('/api/auth/refresh').send({}).expect(401);
    });

    it('token phiên bản cũ (không có jti/sid) → 401', async () => {
      const legacy = await new JwtService().signAsync(
        { sub: guideId, email: GUIDE.email, role: 'GUIDE' },
        { secret: process.env.JWT_ACCESS_SECRET, expiresIn: 900 },
      );
      await me(legacy).expect(401);
    });
  });

  describe('Đăng xuất và thu hồi', () => {
    it('logout → access token cũ bị chặn ngay, refresh token cũng hết hiệu lực', async () => {
      const t = (await login(GUIDE)).body;
      await http()
        .post('/api/auth/logout')
        .set('Authorization', `Bearer ${t.accessToken}`)
        .expect(200);

      await me(t.accessToken).expect(401);
      await refresh(t.refreshToken).expect(401);
    });

    it('logout chỉ ảnh hưởng thiết bị hiện tại', async () => {
      const phone = (await login(GUIDE)).body;
      const tablet = (await login(GUIDE)).body;
      await http()
        .post('/api/auth/logout')
        .set('Authorization', `Bearer ${phone.accessToken}`)
        .expect(200);

      await me(tablet.accessToken).expect(200);
      await refresh(tablet.refreshToken).expect(201);
    });

    it('logout-all → mọi thiết bị bị đăng xuất', async () => {
      const phone = (await login(GUIDE)).body;
      const tablet = (await login(GUIDE)).body;
      await http()
        .post('/api/auth/logout-all')
        .set('Authorization', `Bearer ${phone.accessToken}`)
        .expect(200);

      await me(phone.accessToken).expect(401);
      await me(tablet.accessToken).expect(401);
      await refresh(tablet.refreshToken).expect(401);
    });

    it('Admin khóa tài khoản (revokeAllForUser) → mọi phiên bị 401, User khác không ảnh hưởng', async () => {
      const guide = (await login(GUIDE)).body;
      const admin = (await login(ADMIN)).body;

      await tokenStore.revokeAllForUser(guideId);

      await me(guide.accessToken).expect(401);
      await me(admin.accessToken).expect(200);
    });

    it('đăng nhập lại sau khi bị thu hồi thì dùng được bình thường', async () => {
      await login(GUIDE);
      await tokenStore.revokeAllForUser(guideId);
      await sleep(5);
      const fresh = (await login(GUIDE)).body;
      await me(fresh.accessToken).expect(200);
    });
  });

  describe('Admin dùng cookie HttpOnly', () => {
    it('login: refresh token chỉ nằm trong cookie, không có trong body', async () => {
      const res = await login(ADMIN).expect(201);
      expect(res.body.refreshToken).toBeUndefined();
      expect(res.body.accessToken).toBeTypeOf('string');

      const cookie = getCookie(res, 'tour_rt');
      expect(cookie).toBeDefined();
      expect(cookie).toContain('HttpOnly');
      expect(cookie).toContain('Path=/api/auth');
      expect(cookie).toContain('SameSite=Strict');
      // 12 giờ
      expect(cookie).toContain('Max-Age=43200');
    });

    it('refresh chỉ bằng cookie → cấp cookie mới', async () => {
      const loginRes = await login(ADMIN);
      const cookie = getCookie(loginRes, 'tour_rt')!.split(';')[0];

      const res = await http()
        .post('/api/auth/refresh')
        .set('Cookie', cookie)
        .expect(201);
      const next = getCookie(res, 'tour_rt')!.split(';')[0];
      expect(next).not.toBe(cookie);
      expect(res.body.refreshToken).toBeUndefined();
    });

    it('logout xóa cookie', async () => {
      const t = (await login(ADMIN)).body;
      const res = await http()
        .post('/api/auth/logout')
        .set('Authorization', `Bearer ${t.accessToken}`)
        .expect(200);
      expect(getCookie(res, 'tour_rt')).toMatch(/Expires=Thu, 01 Jan 1970/);
    });
  });

  describe('Xác thực lại trước thao tác nhạy cảm', () => {
    it('chưa reauth → 403 REAUTH_REQUIRED; reauth đúng → 200; hết hạn → lại 403', async () => {
      const t = (await login(ADMIN)).body;
      const danger = () =>
        http()
          .post('/api/probe/danger')
          .set('Authorization', `Bearer ${t.accessToken}`);

      const denied = await danger().expect(403);
      expect(denied.body.code).toBe('REAUTH_REQUIRED');

      await http()
        .post('/api/auth/reauth')
        .set('Authorization', `Bearer ${t.accessToken}`)
        .send({ password: 'sai' })
        .expect(401);

      await http()
        .post('/api/auth/reauth')
        .set('Authorization', `Bearer ${t.accessToken}`)
        .send({ password: ADMIN.password })
        .expect(200);
      await danger().expect(201);

      await sleep(1100); // REAUTH_TTL_SEC=1 trong test
      await danger().expect(403);
    });

    it('reauth của thiết bị này không áp cho thiết bị khác', async () => {
      const a = (await login(ADMIN)).body;
      const b = (await login(ADMIN)).body;
      await http()
        .post('/api/auth/reauth')
        .set('Authorization', `Bearer ${a.accessToken}`)
        .send({ password: ADMIN.password })
        .expect(200);

      await http()
        .post('/api/probe/danger')
        .set('Authorization', `Bearer ${b.accessToken}`)
        .expect(403);
    });
  });

  describe('Rate limit', () => {
    it('login:ip – lần thứ 11 trong một phút từ cùng IP → 429 kèm Retry-After', async () => {
      for (let i = 0; i < 10; i++) {
        const res = await login(GUIDE, '1.2.3.4').expect(201);
        expect(res.headers['x-ratelimit-limit']).toBe('10');
      }
      const blocked = await login(GUIDE, '1.2.3.4').expect(429);
      expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
      expect(blocked.headers['x-ratelimit-remaining']).toBe('0');
    });

    it('IP khác (X-Forwarded-For qua Nginx) có bộ đếm riêng', async () => {
      for (let i = 0; i < 10; i++) await login(GUIDE, '1.2.3.4');
      await login(GUIDE, '1.2.3.4').expect(429);
      await login(GUIDE, '5.6.7.8').expect(201);
    });

    it('login:fail – sai 5 lần thì lần 6 bị 429 dù mật khẩu đúng, kể cả từ IP khác', async () => {
      for (let i = 0; i < 5; i++) {
        await login({ ...GUIDE, password: 'sai' }, `9.9.9.${i}`).expect(401);
      }
      await login(GUIDE, '9.9.9.200').expect(429);
    });

    it('login:fail – đăng nhập đúng thì xóa bộ đếm sai', async () => {
      for (let i = 0; i < 4; i++)
        await login({ ...GUIDE, password: 'sai' }, `8.8.8.${i}`);
      await login(GUIDE, '8.8.8.100').expect(201);
      for (let i = 0; i < 4; i++) {
        await login({ ...GUIDE, password: 'sai' }, `8.8.8.${10 + i}`).expect(
          401,
        );
      }
    });

    it('api:user – request đã đăng nhập đếm theo userId, có header X-RateLimit', async () => {
      const t = (await login(GUIDE)).body;
      const res = await me(t.accessToken).expect(200);
      expect(res.headers['x-ratelimit-limit']).toBe('120');
      expect(Number(res.headers['x-ratelimit-remaining'])).toBe(119);
    });

    it('token giả mạo không được tính là api:user (rơi về api:anon theo IP)', async () => {
      const res = await me('gia.mao.token').expect(401);
      expect(res.headers['x-ratelimit-limit']).toBe('60');
    });
  });
});
