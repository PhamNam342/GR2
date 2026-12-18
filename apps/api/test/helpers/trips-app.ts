import type { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { configureHttpApp } from '../../src/app.setup.js';
import { RateLimitModule } from '../../src/common/rate-limit/rate-limit.module.js';
import { RedisModule } from '../../src/common/redis/redis.module.js';
import { RedisService } from '../../src/common/redis/redis.service.js';
import { configurationLoaders } from '../../src/config/index.js';
import { AuthModule } from '../../src/modules/auth/auth.module.js';
import { TripsModule } from '../../src/modules/trips/trips.module.js';
import { UsersModule } from '../../src/modules/users/users.module.js';
import { RealtimeModule } from '../../src/modules/realtime/realtime.module.js';
import { RoundsModule } from '../../src/modules/rounds/rounds.module.js';
import { AttendanceModule } from '../../src/modules/attendance/attendance.module.js';
import { BusesModule } from '../../src/modules/buses/buses.module.js';
import { PG_TEST_URL } from './postgres.js';
import { FakeMailService } from './fake-mail.service.js';
import { MailModule } from '../../src/modules/mail/mail.module.js';
import { MailService } from '../../src/modules/mail/mail.service.js';

/**
 * Ứng dụng thật (Auth + Users + Trips) trên PostgreSQL test + Redis test.
 * Schema do resetTestDatabase() tạo trước (migration), app không tự chạy migration.
 */
export async function createTripsTestApp(
  options: { rounds?: boolean } = {},
): Promise<{
  app: INestApplication;
  redis: RedisService;
  mail: FakeMailService;
}> {
  const mail = new FakeMailService();
  const moduleRef = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({
        isGlobal: true,
        ignoreEnvFile: true,
        load: configurationLoaders,
      }),
      TypeOrmModule.forRoot({
        type: 'postgres',
        url: PG_TEST_URL,
        // Giống DatabaseModule: entity nạp qua forFeature của từng module
        autoLoadEntities: true,
        synchronize: false,
      }),
      RedisModule,
      RateLimitModule,
      MailModule,
      UsersModule,
      AuthModule,
      TripsModule,
      BusesModule,
      // Mở / đóng Round + MQTT – chỉ khi test cần (cần broker MQTT)
      ...(options.rounds
        ? [RealtimeModule, RoundsModule, AttendanceModule]
        : []),
    ],
  })
    .overrideProvider(MailService)
    .useValue(mail)
    .compile();

  const app = moduleRef.createNestApplication<NestExpressApplication>();
  configureHttpApp(app);
  await app.init();
  return { app, redis: app.get(RedisService), mail };
}
