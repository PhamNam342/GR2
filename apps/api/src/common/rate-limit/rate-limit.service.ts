import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import type { Redis } from 'ioredis';
import { RateLimitKeys } from '@tour/shared';
import { RedisService } from '../redis/redis.service.js';
import type {
  RateLimitPolicy,
  RateLimitPolicyName,
} from '../../config/rate-limit.config.js';
import { SLIDING_WINDOW_LUA } from './sliding-window-script.js';

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSec: number;
  /** true khi Redis lỗi và request được cho qua (fail-open) */
  degraded?: boolean;
}

type SlidingWindowClient = Redis & {
  slidingWindow(
    key: string,
    windowMs: number,
    limit: number,
    member: string,
    record: '0' | '1',
  ): Promise<[number, number, number]>;
};

const defined = new WeakSet<Redis>();

@Injectable()
export class RateLimitService {
  private readonly logger = new Logger(RateLimitService.name);

  constructor(
    private readonly redisService: RedisService,
    private readonly configService: ConfigService,
  ) {}

  isEnabled(): boolean {
    return this.configService.get<boolean>('rateLimit.enabled', true);
  }

  getPolicy(name: RateLimitPolicyName): RateLimitPolicy {
    const policy = this.configService.get<RateLimitPolicy>(
      `rateLimit.policies.${name}`,
    );
    if (!policy) {
      throw new Error(`Chưa khai báo rate limit policy '${name}'`);
    }
    return policy;
  }

  /** Ghi nhận một request và cho biết có được phép hay không */
  consume(name: RateLimitPolicyName, subject: string) {
    return this.run(name, subject, true);
  }

  /** Chỉ kiểm tra, không ghi nhận (dùng cho login:fail trước khi so mật khẩu) */
  peek(name: RateLimitPolicyName, subject: string) {
    return this.run(name, subject, false);
  }

  /** Xóa bộ đếm (ví dụ đăng nhập đúng thì xóa login:fail) */
  async reset(name: RateLimitPolicyName, subject: string): Promise<void> {
    try {
      await this.redisService
        .getClient()
        .del(RateLimitKeys.bucket(name, subject));
    } catch (err) {
      this.logger.warn(
        `Không xóa được bộ đếm ${name}/${subject}: ${(err as Error).message}`,
      );
    }
  }

  private async run(
    name: RateLimitPolicyName,
    subject: string,
    record: boolean,
  ): Promise<RateLimitResult> {
    const policy = this.getPolicy(name);
    try {
      const [allowed, count, retryMs] = await this.client().slidingWindow(
        RateLimitKeys.bucket(name, subject),
        policy.windowSec * 1000,
        policy.limit,
        randomUUID(),
        record ? '1' : '0',
      );
      return {
        allowed: allowed === 1,
        limit: policy.limit,
        remaining: Math.max(0, policy.limit - count),
        retryAfterSec: Math.ceil(retryMs / 1000),
      };
    } catch (err) {
      // Fail-open: rate limit là lớp bảo vệ phụ, Redis lỗi thì không chặn người dùng
      this.logger.warn(
        `Rate limit ${name} bị bỏ qua do lỗi Redis: ${(err as Error).message}`,
      );
      return {
        allowed: true,
        limit: policy.limit,
        remaining: policy.limit,
        retryAfterSec: 0,
        degraded: true,
      };
    }
  }

  private client(): SlidingWindowClient {
    const client = this.redisService.getClient();
    if (!defined.has(client)) {
      client.defineCommand('slidingWindow', {
        numberOfKeys: 1,
        lua: SLIDING_WINDOW_LUA,
      });
      defined.add(client);
    }
    return client as SlidingWindowClient;
  }
}
