import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { TokenStoreModule } from '../auth/token-store.module.js';
import { RealtimeModule } from '../realtime/realtime.module.js';
import { RoundStateModule } from '../round-state/round-state.module.js';
import { TripAccessModule } from '../trips/access/trip-access.module.js';
import { AttendanceCommandHandler } from './attendance-command.handler.js';

/**
 * Coordinator điểm danh: nhận lệnh MQTT của Guide, xác thực, kiểm quyền,
 * áp vào State trong Redis (Lua) rồi phát Event (README module rounds, mục 3).
 */
@Module({
  imports: [
    RealtimeModule,
    RoundStateModule,
    TokenStoreModule,
    TripAccessModule,
    JwtModule.register({}),
  ],
  providers: [AttendanceCommandHandler],
})
export class AttendanceModule {}
