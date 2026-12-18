import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { configurationLoaders, validateEnv } from './config/index.js';
import { DatabaseModule } from './database/database.module.js';
import { RedisModule } from './common/redis/redis.module.js';
import { RateLimitModule } from './common/rate-limit/rate-limit.module.js';
import { RoundStateModule } from './modules/round-state/round-state.module.js';
import { HealthModule } from './modules/health/health.module.js';
import { UsersModule } from './modules/users/users.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { SheetsModule } from './modules/sheets/sheets.module.js';
import { TripsModule } from './modules/trips/trips.module.js';
import { RealtimeModule } from './modules/realtime/realtime.module.js';
import { RoundsModule } from './modules/rounds/rounds.module.js';
import { AttendanceModule } from './modules/attendance/attendance.module.js';
import { BusesModule } from './modules/buses/buses.module.js';
import { MailModule } from './modules/mail/mail.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '../.env', '../../.env'],
      validate: validateEnv,
      load: configurationLoaders,
    }),
    DatabaseModule,
    RedisModule,
    RateLimitModule,
    MailModule,
    RoundStateModule,
    HealthModule,
    UsersModule,
    AuthModule,
    SheetsModule,
    TripsModule,
    RealtimeModule,
    RoundsModule,
    AttendanceModule,
    BusesModule,
  ],
})
export class AppModule {}
