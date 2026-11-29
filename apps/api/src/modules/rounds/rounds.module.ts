import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { TokenStoreModule } from '../auth/token-store.module.js';
import { RealtimeModule } from '../realtime/realtime.module.js';
import { RoundStateModule } from '../round-state/round-state.module.js';
import { AttendanceCommandHandler } from './attendance-command.handler.js';
import { RoundSchedulerService } from './round-scheduler.service.js';
import { RoundsController } from './rounds.controller.js';
import { RoundsService } from './rounds.service.js';

@Module({
  imports: [
    RealtimeModule,
    RoundStateModule,
    TokenStoreModule,
    JwtModule.register({}),
  ],
  controllers: [RoundsController],
  providers: [RoundsService, AttendanceCommandHandler, RoundSchedulerService],
  exports: [RoundsService],
})
export class RoundsModule {}
