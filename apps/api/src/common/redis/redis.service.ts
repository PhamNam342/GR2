import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private client!: Redis;

  constructor(private readonly configService: ConfigService) {}

  onModuleInit() {
    const url = this.configService.get<string>('redis.url');
    const host = this.configService.get<string>('redis.host', 'localhost');
    const port = this.configService.get<number>('redis.port', 6379);
    const username = this.configService.get<string>('redis.username');
    const password = this.configService.get<string>('redis.password');
    const maxRetries = this.configService.get<number>(
      'redis.maxRetriesPerRequest',
      3,
    );
    const maxDelay = this.configService.get<number>(
      'redis.retryDelayMaxMs',
      3000,
    );

    const retryStrategy = (times: number) => Math.min(times * 100, maxDelay);
    // ioredis tự thêm tiền tố vào mọi khóa, kể cả KEYS[] của script Lua
    const keyPrefix = this.configService.get<string>('redis.keyPrefix');
    if (keyPrefix) {
      this.logger.log(`Dùng tiền tố khóa Redis: "${keyPrefix}"`);
    }

    if (url) {
      // Che giấu mật khẩu khi in log
      const safeUrl = url.replace(/:[^:@]+@/, ':***@');
      this.logger.log(`Connecting to Redis via URL: ${safeUrl}...`);
      this.client = new Redis(url, {
        maxRetriesPerRequest: maxRetries,
        retryStrategy,
        keyPrefix,
      });
    } else {
      this.logger.log(`Connecting to Redis at ${host}:${port}...`);
      this.client = new Redis({
        host,
        port,
        username: username || undefined,
        password: password || undefined,
        maxRetriesPerRequest: maxRetries,
        retryStrategy,
        keyPrefix,
      });
    }

    this.client.on('connect', () => {
      this.logger.log('✅ Kết nối Redis thành công');
    });

    this.client.on('error', (err) => {
      this.logger.error(`❌ Lỗi kết nối Redis: ${err.message}`, err.stack);
    });
  }

  async onModuleDestroy() {
    if (this.client) {
      await this.client.quit();
      this.logger.log('Đã ngắt kết nối Redis');
    }
  }

  /**
   * Lấy instance ioredis gốc để chạy Lua script, pipeline, Stream hoặc transaction
   */
  getClient(): Redis {
    return this.client;
  }

  /**
   * Kiểm tra nhanh trạng thái kết nối Redis (phục vụ health check)
   */
  async ping(): Promise<boolean> {
    try {
      const res = await this.client.ping();
      return res === 'PONG';
    } catch {
      return false;
    }
  }

  // --- Các hàm thao tác cơ bản ---

  async get(key: string): Promise<string | null> {
    return this.client.get(key);
  }

  async set(
    key: string,
    value: string,
    ttlSeconds?: number,
  ): Promise<'OK' | null> {
    if (ttlSeconds) {
      return this.client.set(key, value, 'EX', ttlSeconds);
    }
    return this.client.set(key, value);
  }

  /** SET NX EX – true nếu đặt được (khóa chưa tồn tại) */
  async setIfAbsent(
    key: string,
    value: string,
    ttlSeconds: number,
  ): Promise<boolean> {
    return (await this.client.set(key, value, 'EX', ttlSeconds, 'NX')) === 'OK';
  }

  async del(key: string): Promise<number> {
    return this.client.del(key);
  }

  async hget(key: string, field: string): Promise<string | null> {
    return this.client.hget(key, field);
  }

  async hset(key: string, field: string, value: string): Promise<number> {
    return this.client.hset(key, field, value);
  }

  async hgetall(key: string): Promise<Record<string, string>> {
    return this.client.hgetall(key);
  }

  async incr(key: string): Promise<number> {
    return this.client.incr(key);
  }

  async xadd(
    streamKey: string,
    ...args: (string | number)[]
  ): Promise<string | null> {
    return this.client.xadd(streamKey, '*', ...args);
  }
}
