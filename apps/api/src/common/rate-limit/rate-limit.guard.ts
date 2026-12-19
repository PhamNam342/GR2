import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request, Response } from 'express';
import type { RateLimitPolicyName } from '../../config/rate-limit.config.js';
import { parseCookies } from '../utils/cookie.util.js';
import {
  RATE_LIMIT_POLICY_KEY,
  SKIP_RATE_LIMIT_KEY,
} from './rate-limit.decorator.js';
import { RateLimitExceededException } from './rate-limit.exception.js';
import { RateLimitService } from './rate-limit.service.js';

/**
 * Guard toàn cục (APP_GUARD). Chạy trước JwtAuthGuard nên tự kiểm tra chữ ký token
 * để lấy userId/sid – không tin token chưa kiểm tra, tránh bị giả userId để làm cạn
 * hạn mức của người khác.
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly rateLimitService: RateLimitService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    if (!this.rateLimitService.isEnabled()) return true;

    const targets = [context.getHandler(), context.getClass()];
    if (
      this.reflector.getAllAndOverride<boolean>(SKIP_RATE_LIMIT_KEY, targets)
    ) {
      return true;
    }

    const req = context.switchToHttp().getRequest<Request>();
    const res = context.switchToHttp().getResponse<Response>();
    const explicit = this.reflector.getAllAndOverride<RateLimitPolicyName>(
      RATE_LIMIT_POLICY_KEY,
      targets,
    );

    const { policy, subject } = await this.resolve(explicit, req);
    const result = await this.rateLimitService.consume(policy, subject);

    res.setHeader('X-RateLimit-Limit', String(result.limit));
    res.setHeader('X-RateLimit-Remaining', String(result.remaining));

    if (!result.allowed) {
      throw new RateLimitExceededException(result.retryAfterSec, result.limit);
    }
    return true;
  }

  private async resolve(
    explicit: RateLimitPolicyName | undefined,
    req: Request,
  ): Promise<{ policy: RateLimitPolicyName; subject: string }> {
    const ip = `ip:${req.ip ?? 'unknown'}`;

    switch (explicit) {
      case 'login:ip':
      case 'api:anon':
      case 'password:forgot':
        return { policy: explicit, subject: ip };

      case 'refresh': {
        const body = req.body as { refreshToken?: unknown } | undefined;
        const cookieName = this.configService.get<string>(
          'jwt.refreshCookieName',
          'tour_rt',
        );
        const token =
          (typeof body?.refreshToken === 'string' && body.refreshToken) ||
          parseCookies(req.headers.cookie)[cookieName];
        const sid = await this.verifyClaim(token, 'jwt.refreshSecret', 'sid');
        return { policy: 'refresh', subject: sid ? `sid:${sid}` : ip };
      }

      case 'webhook': {
        const tripId = (req.body as { tripId?: unknown } | undefined)?.tripId;
        return {
          policy: 'webhook',
          subject: typeof tripId === 'string' && tripId ? `trip:${tripId}` : ip,
        };
      }

      case 'sheet:preview': {
        // Route đã yêu cầu đăng nhập: đếm theo userId, chưa đăng nhập thì theo IP
        const sub = await this.bearerSubject(req);
        return { policy: explicit, subject: sub ? `user:${sub}` : ip };
      }

      default: {
        // api:user nếu có access token hợp lệ, ngược lại api:anon theo IP
        const sub = await this.bearerSubject(req);
        return sub
          ? { policy: 'api:user', subject: `user:${sub}` }
          : { policy: 'api:anon', subject: ip };
      }
    }
  }

  private async bearerSubject(req: Request): Promise<string | undefined> {
    const [type, token] = req.headers.authorization?.split(' ') ?? [];
    return type === 'Bearer'
      ? this.verifyClaim(token, 'jwt.accessSecret', 'sub')
      : undefined;
  }

  private async verifyClaim(
    token: string | undefined,
    secretKey: string,
    claim: 'sub' | 'sid',
  ): Promise<string | undefined> {
    if (!token) return undefined;
    try {
      const payload = await this.jwtService.verifyAsync<
        Record<string, unknown>
      >(token, { secret: this.configService.get<string>(secretKey) });
      const value = payload[claim];
      return typeof value === 'string' ? value : undefined;
    } catch {
      return undefined;
    }
  }
}
