import { ConfigService } from '@nestjs/config';
import { RedisService } from '../../src/common/redis/redis.service.js';

/**
 * Tạo RedisService trỏ vào database test. Từ chối chạy trên DB 0 để không xóa nhầm dữ liệu dev.
 */
export async function createTestRedis(): Promise<RedisService> {
  const url = process.env.REDIS_URL!;
  const service = new RedisService(
    new ConfigService({
      redis: { url, maxRetriesPerRequest: 1, retryDelayMaxMs: 200 },
    }),
  );
  service.onModuleInit();

  const client = service.getClient();
  if ((client.options.db ?? 0) === 0) {
    throw new Error(
      `Integration test phải dùng Redis DB khác 0 (đang là ${url}). Ví dụ: redis://localhost:6379/15`,
    );
  }
  try {
    await client.ping();
  } catch (err) {
    throw new Error(
      `Không kết nối được Redis test tại ${url}. Chạy: docker compose -f infra/docker-compose.yml up -d redis\n${(err as Error).message}`,
    );
  }
  return service;
}

/** Liệt kê mọi khóa có TTL = -1 (không hết hạn) – vi phạm quy tắc noeviction */
export async function keysWithoutTtl(service: RedisService): Promise<string[]> {
  const client = service.getClient();
  const keys = await client.keys('*');
  const result: string[] = [];
  for (const key of keys) {
    if ((await client.ttl(key)) === -1) result.push(key);
  }
  return result;
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
