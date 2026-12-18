import { Module } from '@nestjs/common';
import { TripAccessService } from './trip-access.service.js';

/** Module nhỏ để rounds / attendance kiểm quyền mà không kéo cả TripsModule (Sheets, Auth…) */
@Module({
  providers: [TripAccessService],
  exports: [TripAccessService],
})
export class TripAccessModule {}
