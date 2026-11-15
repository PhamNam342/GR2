import type { ExecutionContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { RateLimitGuard } from './rate-limit.guard.js';
import { RateLimitExceededException } from './rate-limit.exception.js';
import type { RateLimitService } from './rate-limit.service.js';

/** Unit test: xác định đúng policy/subject, không cần Redis */
describe('RateLimitGuard', () => {
  const jwt = new JwtService();
  const config = new ConfigService({
    jwt: {
      accessSecret: 'acc',
      refreshSecret: 'ref',
      refreshCookieName: 'tour_rt',
    },
  });

  const calls: Array<{ policy: string; subject: string }> = [];
  let allowed = true;
  const fakeService = {
    isEnabled: () => true,
    consume: async (policy: string, subject: string) => {
      calls.push({ policy, subject });
      return {
        allowed,
        limit: 10,
        remaining: allowed ? 9 : 0,
        retryAfterSec: allowed ? 0 : 30,
      };
    },
  } as unknown as RateLimitService;

  function context(
    req: Record<string, unknown>,
    meta: Record<string, unknown> = {},
  ): { ctx: ExecutionContext; headers: Record<string, string> } {
    const headers: Record<string, string> = {};
    const handler = () => undefined;
    for (const [k, v] of Object.entries(meta))
      Reflect.defineMetadata(k, v, handler);
    const ctx = {
      getType: () => 'http',
      getHandler: () => handler,
      getClass: () => class {},
      switchToHttp: () => ({
        getRequest: () => ({ headers: {}, ip: '1.1.1.1', ...req }),
        getResponse: () => ({
          setHeader: (k: string, v: string) => (headers[k] = v),
        }),
      }),
    } as unknown as ExecutionContext;
    return { ctx, headers };
  }

  const guard = new RateLimitGuard(new Reflector(), fakeService, jwt, config);

  beforeEach(() => {
    calls.length = 0;
    allowed = true;
  });

  it('không có token → api:anon theo IP', async () => {
    const { ctx, headers } = context({});
    await guard.canActivate(ctx);
    expect(calls).toEqual([{ policy: 'api:anon', subject: 'ip:1.1.1.1' }]);
    expect(headers['X-RateLimit-Limit']).toBe('10');
  });

  it('access token hợp lệ → api:user theo userId', async () => {
    const token = await jwt.signAsync({ sub: 'u1' }, { secret: 'acc' });
    const { ctx } = context({ headers: { authorization: `Bearer ${token}` } });
    await guard.canActivate(ctx);
    expect(calls[0]).toEqual({ policy: 'api:user', subject: 'user:u1' });
  });

  it('token ký sai secret (giả userId nạn nhân) → không được tính cho userId đó', async () => {
    const forged = await jwt.signAsync({ sub: 'victim' }, { secret: 'hacker' });
    const { ctx } = context({ headers: { authorization: `Bearer ${forged}` } });
    await guard.canActivate(ctx);
    expect(calls[0]).toEqual({ policy: 'api:anon', subject: 'ip:1.1.1.1' });
  });

  it('refresh: lấy sid từ refresh token trong cookie', async () => {
    const rt = await jwt.signAsync({ sub: 'u1', sid: 's1' }, { secret: 'ref' });
    const { ctx } = context(
      { headers: { cookie: `tour_rt=${rt}` } },
      { rateLimitPolicy: 'refresh' },
    );
    await guard.canActivate(ctx);
    expect(calls[0]).toEqual({ policy: 'refresh', subject: 'sid:s1' });
  });

  it('webhook: đếm theo tripId', async () => {
    const { ctx } = context(
      { body: { tripId: 't9' } },
      { rateLimitPolicy: 'webhook' },
    );
    await guard.canActivate(ctx);
    expect(calls[0]).toEqual({ policy: 'webhook', subject: 'trip:t9' });
  });

  it('@SkipRateLimit() → không gọi Redis', async () => {
    const { ctx } = context({}, { skipRateLimit: true });
    expect(await guard.canActivate(ctx)).toBe(true);
    expect(calls).toHaveLength(0);
  });

  it('vượt giới hạn → ném RateLimitExceededException (429)', async () => {
    allowed = false;
    const { ctx } = context({}, { rateLimitPolicy: 'login:ip' });
    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(
      RateLimitExceededException,
    );
  });
});
