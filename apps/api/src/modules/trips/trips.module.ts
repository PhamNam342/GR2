import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  Bus,
  Round,
  RoundAttendance,
  RoundBusGuide,
  RoundEvent,
  Trip,
  TripBus,
  TripPassenger,
} from '../../database/entities/index.js';
import { AuthModule } from '../auth/auth.module.js';
import { SheetsModule } from '../sheets/sheets.module.js';
import { TripAccessModule } from './access/trip-access.module.js';
import { TripQueryController } from './trip-query.controller.js';
import { TripQueryService } from './trip-query.service.js';
import { TripSheetService } from './trip-sheet.service.js';
import { TripsController } from './trips.controller.js';
import { TripsService } from './trips.service.js';

/**
 * Lưu nháp / tạo Trip từ dữ liệu Sheet đã kiểm tra (README.md cùng thư mục).
 * forFeature bắt buộc: DatabaseModule dùng autoLoadEntities – entity chỉ có metadata
 * khi được đăng ký ở một module (thiếu sẽ lỗi "this.subQuery is not a function" khi insert).
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      Bus,
      Trip,
      TripBus,
      TripPassenger,
      Round,
      RoundBusGuide,
      RoundAttendance,
      RoundEvent,
    ]),
    AuthModule,
    SheetsModule,
    TripAccessModule,
  ],
  controllers: [TripsController, TripQueryController],
  providers: [TripsService, TripSheetService, TripQueryService],
})
export class TripsModule {}
