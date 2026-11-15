import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { AuthKeys } from '@tour/shared';
import type { RedisService } from '../src/common/redis/redis.service.js';
import { TokenStoreService } from '../src/modules/auth/token-store.service.js';
import { createTestRedis, keysWithoutTtl, sleep } from './helpers/redis.js';

/**
 * Kiểm thử TokenStoreService với Redis thật (modules/auth/README.md mục 5, 9).
 */
describe('TokenStoreService (Redis)', () => {
  let redis: RedisService;
  let store: TokenStoreService;
  const TTL = 3600;

  beforeAll(async () => {
    redis = await createTestRedis();
    store = new TokenStoreService(
      redis,
      new ConfigService({ jwt: { refreshGraceSec: 1, accessTtlSec: 900 } }),
    );
  });

  beforeEach(async () => {
    await redis.getClient().flushdb();
  });

  afterAll(async () => {
    await redis.onModuleDestroy();
  });

  const newSession = async () => {
    const userId = randomUUID();
    const sid = randomUUID();
    const jti = randomUUID();
    await store.createSession(userId, sid, jti, TTL);
    return { userId, sid, jti };
  };

  const rotate = (
    s: { userId: string; sid: string },
    oldJti: string,
    newJti = randomUUID(),
  ) =>
    store.rotate({
      userId: s.userId,
      sid: s.sid,
      oldJti,
      newJti,
      refreshTtlSec: TTL,
      issued: { token: newJti },
    });

  it('xoay vòng: jti hiện hành đổi sang jti mới', async () => {
    const s = await newSession();
    const j2 = randomUUID();

    expect(await rotate(s, s.jti, j2)).toEqual({ status: 'OK' });
    expect(await redis.get(AuthKeys.session(s.userId, s.sid))).toBe(j2);
  });

  it('gửi lại token cũ trong thời gian ân hạn → GRACE, trả đúng cặp token đã cấp', async () => {
    const s = await newSession();
    const j2 = randomUUID();
    await rotate(s, s.jti, j2);

    const again = await rotate(s, s.jti);
    expect(again).toEqual({ status: 'GRACE', issued: { token: j2 } });
    // phiên không bị hủy, jti hiện hành vẫn là j2
    expect(await redis.get(AuthKeys.session(s.userId, s.sid))).toBe(j2);
  });

  it('gửi lại token cũ SAU thời gian ân hạn → REUSE_DETECTED và hủy cả phiên', async () => {
    const s = await newSession();
    const j2 = randomUUID();
    await rotate(s, s.jti, j2);
    await sleep(1100);

    expect(await rotate(s, s.jti)).toEqual({ status: 'REUSE_DETECTED' });
    // token mới (j2) cũng không dùng được nữa
    expect(await rotate(s, j2)).toEqual({ status: 'SESSION_REVOKED' });
    expect(
      await redis.getClient().sismember(AuthKeys.userSessions(s.userId), s.sid),
    ).toBe(0);
  });

  it('jti lạ (chưa từng cấp) → REUSE_DETECTED', async () => {
    const s = await newSession();
    expect(await rotate(s, randomUUID())).toEqual({ status: 'REUSE_DETECTED' });
  });

  it('10 request refresh song song cùng một token → đúng 1 lần OK, còn lại GRACE', async () => {
    const s = await newSession();
    const results = await Promise.all(
      Array.from({ length: 10 }, () => rotate(s, s.jti)),
    );

    const ok = results.filter((r) => r.status === 'OK');
    const grace = results.filter((r) => r.status === 'GRACE');
    expect(ok).toHaveLength(1);
    expect(grace).toHaveLength(9);
  });

  it('phiên đã đăng xuất → SESSION_REVOKED', async () => {
    const s = await newSession();
    await store.revokeSession(s.userId, s.sid);
    expect(await rotate(s, s.jti)).toEqual({ status: 'SESSION_REVOKED' });
  });

  it('blacklist access token', async () => {
    const jti = randomUUID();
    const sub = randomUUID();
    const exp = Math.floor(Date.now() / 1000) + 600;

    expect(await store.isAccessRevoked({ sub, jti, ts: Date.now() })).toBe(
      false,
    );
    await store.blacklistAccess(jti, exp);
    expect(await store.isAccessRevoked({ sub, jti, ts: Date.now() })).toBe(
      true,
    );

    const ttl = await redis.getClient().ttl(AuthKeys.accessBlacklist(jti));
    expect(ttl).toBeGreaterThan(590);
    expect(ttl).toBeLessThanOrEqual(600);
  });

  it('không ghi blacklist cho token đã hết hạn', async () => {
    const jti = randomUUID();
    await store.blacklistAccess(jti, Math.floor(Date.now() / 1000) - 5);
    expect(await redis.get(AuthKeys.accessBlacklist(jti))).toBeNull();
  });

  it('thu hồi toàn bộ: token ký trước mốc bị chặn, token ký sau vẫn dùng được, mọi phiên bị xóa', async () => {
    const userId = randomUUID();
    const sids = [randomUUID(), randomUUID()];
    for (const sid of sids)
      await store.createSession(userId, sid, randomUUID(), TTL);

    const before = Date.now() - 1;
    await store.revokeAllForUser(userId);
    await sleep(5);
    const after = Date.now();

    expect(
      await store.isAccessRevoked({ sub: userId, jti: 'a', ts: before }),
    ).toBe(true);
    expect(
      await store.isAccessRevoked({ sub: userId, jti: 'b', ts: after }),
    ).toBe(false);
    for (const sid of sids) {
      expect(await redis.get(AuthKeys.session(userId, sid))).toBeNull();
    }
    expect(await redis.getClient().exists(AuthKeys.userSessions(userId))).toBe(
      0,
    );
  });

  it('token không có claim ts thì dùng iat (giây)', async () => {
    const userId = randomUUID();
    await store.revokeAllForUser(userId);
    const iatBefore = Math.floor(Date.now() / 1000) - 10;
    expect(
      await store.isAccessRevoked({ sub: userId, jti: 'x', iat: iatBefore }),
    ).toBe(true);
  });

  it('xác thực lại (reauth) có hiệu lực rồi tự hết hạn', async () => {
    const userId = randomUUID();
    const sid = randomUUID();
    expect(await store.hasReauth(userId, sid)).toBe(false);
    await store.markReauth(userId, sid, 1);
    expect(await store.hasReauth(userId, sid)).toBe(true);
    await sleep(1100);
    expect(await store.hasReauth(userId, sid)).toBe(false);
  });

  it('mọi khóa auth:* đều có TTL (bắt buộc vì noeviction)', async () => {
    const s = await newSession();
    await rotate(s, s.jti);
    await store.markReauth(s.userId, s.sid, 300);
    await store.blacklistAccess(
      randomUUID(),
      Math.floor(Date.now() / 1000) + 600,
    );
    const other = await newSession();
    await store.revokeAllForUser(other.userId);

    expect(await keysWithoutTtl(redis)).toEqual([]);
  });
});
