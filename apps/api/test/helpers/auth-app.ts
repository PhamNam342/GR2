import { Controller, INestApplication, Post } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { configurationLoaders } from '../../src/config/index.js';
import { RedisModule } from '../../src/common/redis/redis.module.js';
import { RedisService } from '../../src/common/redis/redis.service.js';
import { RateLimitModule } from '../../src/common/rate-limit/rate-limit.module.js';
import { JwtAuthGuard } from '../../src/common/guards/jwt-auth.guard.js';
import { RequireReauth } from '../../src/common/decorators/require-reauth.decorator.js';
import { AuthController } from '../../src/modules/auth/auth.controller.js';
import { AuthService } from '../../src/modules/auth/auth.service.js';
import { ReauthGuard } from '../../src/modules/auth/reauth.guard.js';
import { TokenStoreModule } from '../../src/modules/auth/token-store.module.js';
import { TokenStoreService } from '../../src/modules/auth/token-store.service.js';
import { UsersService } from '../../src/modules/users/users.service.js';
import { FakeUsersService } from './fake-users.service.js';
import { FakeMailService } from './fake-mail.service.js';
import { MailService } from '../../src/modules/mail/mail.service.js';
import { SheetsController } from '../../src/modules/sheets/sheets.controller.js';
import { SheetsService } from '../../src/modules/sheets/sheets.service.js';
import { GoogleSheetsClient } from '../../src/modules/sheets/google-sheets.client.js';
import { RolesGuard } from '../../src/common/guards/roles.guard.js';

/** Route giả lập thao tác nhạy cảm (như đóng Round) để test @RequireReauth() */
@Controller('probe')
class ProbeController {
  @RequireReauth()
  @Post('danger')
  danger() {
    return { ok: true };
  }
}

export interface AuthTestApp {
  app: INestApplication;
  users: FakeUsersService;
  mail: FakeMailService;
  redis: RedisService;
  tokenStore: TokenStoreService;
  /** Thay fetchImpl để giả lập Google trong test */
  sheetsClient: GoogleSheetsClient;
}

/**
 * Dựng ứng dụng gồm AuthController + RateLimitModule + Redis thật, UsersService giả.
 * Không cần PostgreSQL.
 */
export async function createAuthTestApp(): Promise<AuthTestApp> {
  const users = new FakeUsersService();
  const mail = new FakeMailService();

  const moduleRef = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({
        isGlobal: true,
        ignoreEnvFile: true,
        load: configurationLoaders,
      }),
      RedisModule,
      RateLimitModule,
      TokenStoreModule,
      JwtModule.register({}),
    ],
    controllers: [AuthController, ProbeController, SheetsController],
    providers: [
      AuthService,
      JwtAuthGuard,
      ReauthGuard,
      RolesGuard,
      SheetsService,
      GoogleSheetsClient,
      { provide: UsersService, useValue: users },
      { provide: MailService, useValue: mail },
    ],
  }).compile();

  const app = moduleRef.createNestApplication<NestExpressApplication>();
  // Giống production sau Nginx: tin proxy loopback nên X-Forwarded-For quyết định IP
  app.set('trust proxy', 'loopback');
  app.setGlobalPrefix('api');
  await app.init();

  return {
    app,
    users,
    mail,
    redis: app.get(RedisService),
    tokenStore: app.get(TokenStoreService),
    sheetsClient: app.get(GoogleSheetsClient),
  };
}
