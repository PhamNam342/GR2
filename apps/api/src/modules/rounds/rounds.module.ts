import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { TokenStoreModule } from '../auth/token-store.module.js';
import { BackupModule } from '../backup/backup.module.js';
import { RealtimeModule } from '../realtime/realtime.module.js';
import { RoundStateModule } from '../round-state/round-state.module.js';
import { TripAccessModule } from '../trips/access/trip-access.module.js';
import { RoundSchedulerService } from './round-scheduler.service.js';
import { RoundsController } from './rounds.controller.js';
import { RoundsService } from './rounds.service.js';

/** Vòng đời Round: mở / đóng (tay hoặc theo lịch), snapshot trạng thái điểm danh */
@Module({
  imports: [
    RealtimeModule,
    RoundStateModule,
    TripAccessModule,
    BackupModule,
    // JwtAuthGuard của RoundsController cần JwtService + TokenStoreService
    TokenStoreModule,
    JwtModule.register({}),
  ],
  controllers: [RoundsController],
  providers: [RoundsService, RoundSchedulerService],
  exports: [RoundsService],
})
export class RoundsModule {}
