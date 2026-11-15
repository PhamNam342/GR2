import { Module } from '@nestjs/common';
import { RoundStateService } from './round-state.service.js';

@Module({
  providers: [RoundStateService],
  exports: [RoundStateService],
})
export class RoundStateModule {}
