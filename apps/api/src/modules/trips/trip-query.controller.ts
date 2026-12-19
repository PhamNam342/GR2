import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import type { MyTripItem, TripDetailResponse } from '@tour/shared';
import { actorOf } from '../../common/access/access-actor.js';
import {
  CurrentUser,
  type JwtPayload,
} from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../common/guards/roles.guard.js';
import { TripQueryService } from './trip-query.service.js';

/** Xem Trip đã tạo – Admin và Guide thuộc Trip (TripsController chỉ dành cho Admin) */
@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
export class TripQueryController {
  constructor(private readonly trips: TripQueryService) {}

  /** Chi tiết Trip: xe, Round, Guide theo Xe × Round */
  @Get('trips/:id')
  @Roles('ADMIN', 'GUIDE')
  detail(
    @Param('id') id: string,
    @CurrentUser() user: JwtPayload,
  ): Promise<TripDetailResponse> {
    return this.trips.tripDetail(id, actorOf(user));
  }

  /** App Guide: các Trip mình được phân công */
  @Get('me/trips')
  @Roles('GUIDE', 'ADMIN')
  myTrips(@CurrentUser() user: JwtPayload): Promise<MyTripItem[]> {
    return this.trips.myTrips(user.sub);
  }

  @Get('trips/:id/rounds')
  @Roles('ADMIN', 'GUIDE')
  list(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.trips.listForTrip(id, actorOf(user));
  }
}
