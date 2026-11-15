import { Global, Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { RateLimitExceptionFilter } from './rate-limit.exception.js';
import { RateLimitGuard } from './rate-limit.guard.js';
import { RateLimitService } from './rate-limit.service.js';

/**
 * Rate limit dùng chung toàn API. RedisModule và ConfigModule là global nên không import lại.
 */
@Global()
@Module({
  imports: [JwtModule.register({})],
  providers: [
    RateLimitService,
    { provide: APP_GUARD, useClass: RateLimitGuard },
    { provide: APP_FILTER, useClass: RateLimitExceptionFilter },
  ],
  exports: [RateLimitService],
})
export class RateLimitModule {}
