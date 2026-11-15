import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Redis } from 'ioredis';
import { AuthKeys } from '@tour/shared';
import { RedisService } from '../../common/redis/redis.service.js';
import { ROTATE_REFRESH_LUA } from './lua/rotate-refresh-script.js';

export type RotateResult<T> =
  | { status: 'OK' }
  | { status: 'GRACE'; issued: T }
  | { status: 'REUSE_DETECTED' }
  | { status: 'SESSION_REVOKED' };

export interface RotateInput<T> {
  userId: string;
  sid: string;
  oldJti: string;
  newJti: string;
  refreshTtlSec: number;
  issued: T;
}

/** Các claim cần để kiểm tra access token đã bị thu hồi hay chưa */
export interface AccessClaims {
  sub: string;
  jti: string;
  iat?: number;
  /** thời điểm ký (ms) – chính xác hơn iat (giây) khi so với revoked_at */
  ts?: number;
}

type TokenStoreClient = Redis & {
  rotateRefresh(
    k1: string,
    k2: string,
    k3: string,
    k4: string,
    oldJti: string,
    newJti: string,
    ttlSec: number,
    sid: string,
    graceSec: number,
    issuedJson: string,
  ): Promise<string[]>;
};

const defined = new WeakSet<Redis>();

/**
 * Lưu trạng thái phiên đăng nhập trong Redis: phiên, refresh token hiện hành,
 * blacklist access token, mốc thu hồi toàn bộ, xác thực lại.
 * Thiết kế: modules/auth/README.md.
 */
@Injectable()
export class TokenStoreService {
  constructor(
    private readonly redisService: RedisService,
    private readonly configService: ConfigService,
  ) {}

  /** Đăng nhập: ghi jti refresh hiện hành của phiên và thêm sid vào danh sách phiên */
  async createSession(
    userId: string,
    sid: string,
    refreshJti: string,
    refreshTtlSec: number,
  ): Promise<void> {
    const sessionsKey = AuthKeys.userSessions(userId);
    await this.client()
      .multi()
      .set(AuthKeys.session(userId, sid), refreshJti, 'EX', refreshTtlSec)
      .sadd(sessionsKey, sid)
      .expire(sessionsKey, refreshTtlSec)
      .exec();
  }

  /** Làm mới: đổi jti cũ sang jti mới, nguyên tử, có ân hạn và phát hiện dùng lại */
  async rotate<T>(input: RotateInput<T>): Promise<RotateResult<T>> {
    const { userId, sid } = input;
    const graceSec = this.configService.get<number>('jwt.refreshGraceSec', 30);
    const [status, payload] = await this.client().rotateRefresh(
      AuthKeys.session(userId, sid),
      AuthKeys.sessionPrev(userId, sid),
      AuthKeys.sessionLast(userId, sid),
      AuthKeys.userSessions(userId),
      input.oldJti,
      input.newJti,
      input.refreshTtlSec,
      sid,
      graceSec,
      JSON.stringify(input.issued),
    );

    switch (status) {
      case 'OK':
        return { status: 'OK' };
      case 'GRACE':
        return { status: 'GRACE', issued: JSON.parse(payload) as T };
      case 'REUSE_DETECTED':
        return { status: 'REUSE_DETECTED' };
      default:
        return { status: 'SESSION_REVOKED' };
    }
  }

  /** Đăng xuất một phiên */
  async revokeSession(userId: string, sid: string): Promise<void> {
    await this.client()
      .multi()
      .del(
        AuthKeys.session(userId, sid),
        AuthKeys.sessionPrev(userId, sid),
        AuthKeys.sessionLast(userId, sid),
        AuthKeys.reauth(userId, sid),
      )
      .srem(AuthKeys.userSessions(userId), sid)
      .exec();
  }

  /** Cấm một access token tới khi nó tự hết hạn */
  async blacklistAccess(jti: string, expEpochSec: number): Promise<void> {
    const ttl = expEpochSec - Math.floor(Date.now() / 1000);
    if (ttl > 0) {
      await this.client().set(AuthKeys.accessBlacklist(jti), '1', 'EX', ttl);
    }
  }

  /**
   * Thu hồi mọi phiên của User (đăng xuất mọi thiết bị, đổi mật khẩu, khóa tài khoản).
   * Đặt revoked_at TRƯỚC để chặn ngay mọi access token đã cấp, sau đó xóa phiên.
   */
  async revokeAllForUser(userId: string): Promise<void> {
    const client = this.client();
    const accessTtlSec = this.configService.get<number>(
      'jwt.accessTtlSec',
      900,
    );
    await client.set(
      AuthKeys.userRevokedAt(userId),
      String(Date.now()),
      'EX',
      accessTtlSec,
    );

    const sessionsKey = AuthKeys.userSessions(userId);
    const sids = await client.smembers(sessionsKey);
    const keys = sids.flatMap((sid) => [
      AuthKeys.session(userId, sid),
      AuthKeys.sessionPrev(userId, sid),
      AuthKeys.sessionLast(userId, sid),
      AuthKeys.reauth(userId, sid),
    ]);
    await client.del(sessionsKey, ...keys);
  }

  /** Dùng trong JwtAuthGuard: một lượt MGET cho cả blacklist và mốc thu hồi */
  async isAccessRevoked(claims: AccessClaims): Promise<boolean> {
    const [blacklisted, revokedAt] = await this.client().mget(
      AuthKeys.accessBlacklist(claims.jti),
      AuthKeys.userRevokedAt(claims.sub),
    );
    if (blacklisted !== null) return true;
    if (revokedAt === null) return false;

    const issuedAtMs = claims.ts ?? (claims.iat ?? 0) * 1000;
    return issuedAtMs < Number(revokedAt);
  }

  /** Đánh dấu phiên vừa xác thực lại (README mục 6.5) */
  async markReauth(userId: string, sid: string, ttlSec: number): Promise<void> {
    await this.client().set(AuthKeys.reauth(userId, sid), '1', 'EX', ttlSec);
  }

  async hasReauth(userId: string, sid: string): Promise<boolean> {
    return (await this.client().exists(AuthKeys.reauth(userId, sid))) === 1;
  }

  private client(): TokenStoreClient {
    const client = this.redisService.getClient();
    if (!defined.has(client)) {
      client.defineCommand('rotateRefresh', {
        numberOfKeys: 4,
        lua: ROTATE_REFRESH_LUA,
      });
      defined.add(client);
    }
    return client as TokenStoreClient;
  }
}
