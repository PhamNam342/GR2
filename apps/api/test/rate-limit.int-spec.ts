import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import { RateLimitKeys } from '@tour/shared';
import type { RedisService } from '../src/common/redis/redis.service.js';
import { RateLimitService } from '../src/common/rate-limit/rate-limit.service.js';
import { createTestRedis, keysWithoutTtl, sleep } from './helpers/redis.js';

/**
 * Kiểm thử cửa sổ trượt với Redis thật (common/rate-limit/README.md mục 4, 11).
 */
describe('RateLimitService (Redis)', () => {
  const config = new ConfigService({
    rateLimit: {
      enabled: true,
      policies: {
        'login:ip': { limit: 5, windowSec: 60 },
        'api:anon': { limit: 2, windowSec: 1 },
      },
    },
  });

  let redisA: RedisService;
  let redisB: RedisService;
  let apiA: RateLimitService;
  let apiB: RateLimitService;

  beforeAll(async () => {
    // Hai kết nối riêng = mô phỏng hai bản API sau Nginx
    redisA = await createTestRedis();
    redisB = await createTestRedis();
    apiA = new RateLimitService(redisA, config);
    apiB = new RateLimitService(redisB, config);
  });

  beforeEach(async () => {
    await redisA.getClient().flushdb();
  });

  afterAll(async () => {
    await redisA.onModuleDestroy();
    await redisB.onModuleDestroy();
  });

  it('cho qua đúng `limit` request rồi chặn, kèm Retry-After hợp lý', async () => {
    const results = [];
    for (let i = 0; i < 6; i++)
      results.push(await apiA.consume('login:ip', 'ip:1.1.1.1'));

    expect(results.slice(0, 5).every((r) => r.allowed)).toBe(true);
    expect(results.map((r) => r.remaining).slice(0, 5)).toEqual([
      4, 3, 2, 1, 0,
    ]);
    expect(results[5].allowed).toBe(false);
    expect(results[5].retryAfterSec).toBeGreaterThan(0);
    expect(results[5].retryAfterSec).toBeLessThanOrEqual(60);
  });

  it('hai bản API dùng chung bộ đếm: 20 request song song chỉ 5 được qua (không gấp đôi)', async () => {
    const results = await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        (i % 2 === 0 ? apiA : apiB).consume('login:ip', 'ip:2.2.2.2'),
      ),
    );
    expect(results.filter((r) => r.allowed)).toHaveLength(5);
  });

  it('chủ thể khác nhau có bộ đếm riêng', async () => {
    for (let i = 0; i < 5; i++) await apiA.consume('login:ip', 'ip:3.3.3.3');
    expect((await apiA.consume('login:ip', 'ip:3.3.3.3')).allowed).toBe(false);
    expect((await apiA.consume('login:ip', 'ip:4.4.4.4')).allowed).toBe(true);
  });

  it('request bị chặn không được ghi thêm vào cửa sổ', async () => {
    for (let i = 0; i < 9; i++) await apiA.consume('login:ip', 'ip:5.5.5.5');
    const count = await redisA
      .getClient()
      .zcard(RateLimitKeys.bucket('login:ip', 'ip:5.5.5.5'));
    expect(count).toBe(5);
  });

  it('peek chỉ kiểm tra, không ghi nhận', async () => {
    for (let i = 0; i < 10; i++) await apiA.peek('login:ip', 'ip:6.6.6.6');
    expect((await apiA.consume('login:ip', 'ip:6.6.6.6')).remaining).toBe(4);
  });

  it('reset xóa bộ đếm', async () => {
    for (let i = 0; i < 5; i++) await apiA.consume('login:ip', 'ip:7.7.7.7');
    await apiA.reset('login:ip', 'ip:7.7.7.7');
    expect((await apiA.consume('login:ip', 'ip:7.7.7.7')).allowed).toBe(true);
  });

  it('cửa sổ trượt: request cũ rơi khỏi cửa sổ thì được gọi tiếp', async () => {
    expect((await apiA.consume('api:anon', 'ip:8.8.8.8')).allowed).toBe(true);
    expect((await apiA.consume('api:anon', 'ip:8.8.8.8')).allowed).toBe(true);
    expect((await apiA.consume('api:anon', 'ip:8.8.8.8')).allowed).toBe(false);
    await sleep(1100);
    expect((await apiA.consume('api:anon', 'ip:8.8.8.8')).allowed).toBe(true);
  });

  it('mọi khóa rl:* đều có TTL', async () => {
    await apiA.consume('login:ip', 'ip:9.9.9.9');
    await apiA.consume('api:anon', 'ip:9.9.9.9');
    expect(await keysWithoutTtl(redisA)).toEqual([]);
  });

  it('Redis lỗi → fail-open (cho qua, đánh dấu degraded)', async () => {
    const dead = new Redis({
      port: 1,
      lazyConnect: true,
      enableOfflineQueue: false,
      maxRetriesPerRequest: 0,
      retryStrategy: () => null,
    });
    const broken = new RateLimitService(
      { getClient: () => dead } as unknown as RedisService,
      config,
    );

    const result = await broken.consume('login:ip', 'ip:10.0.0.1');
    expect(result.allowed).toBe(true);
    expect(result.degraded).toBe(true);
    dead.disconnect();
  });
});
