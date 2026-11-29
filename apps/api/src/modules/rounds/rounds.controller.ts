import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import type {
  MyTripItem,
  RoundSnapshotResponse,
  RoundTransitionResponse,
  TripDetailResponse,
} from '@tour/shared';
import {
  CurrentUser,
  type JwtPayload,
} from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../common/guards/roles.guard.js';
import { RoundsService, type RoundActor } from './rounds.service.js';

const actorOf = (user: JwtPayload): RoundActor => ({
  userId: user.sub,
  role: user.role === 'ADMIN' ? 'ADMIN' : 'GUIDE',
});

/** Mở / đóng Round và trạng thái điểm danh (README module rounds) */
@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
export class RoundsController {
  constructor(private readonly rounds: RoundsService) {}

  /** Admin mở Round (sớm hơn giờ tự mở). closePrevious: đóng Round đang mở của Trip trước */
  @Post('rounds/:id/open')
  @Roles('ADMIN')
  @HttpCode(200)
  open(
    @Param('id') id: string,
    @Body() body: { closePrevious?: unknown } | undefined,
    @CurrentUser() user: JwtPayload,
  ): Promise<RoundTransitionResponse> {
    return this.rounds.open(id, actorOf(user), {
      closePrevious: body?.closePrevious === true,
    });
  }

  /** Admin đóng Round: khách chưa điểm danh thành Vắng, ghi kết quả xuống PostgreSQL */
  @Post('rounds/:id/close')
  @Roles('ADMIN')
  @HttpCode(200)
  close(
    @Param('id') id: string,
    @CurrentUser() user: JwtPayload,
  ): Promise<RoundTransitionResponse> {
    return this.rounds.close(id, actorOf(user));
  }

  /** Trạng thái điểm danh hiện tại – app tải khi mở / kết nối lại */
  @Get('rounds/:id/snapshot')
  @Roles('ADMIN', 'GUIDE')
  snapshot(
    @Param('id') id: string,
    @CurrentUser() user: JwtPayload,
  ): Promise<RoundSnapshotResponse> {
    return this.rounds.snapshot(id, actorOf(user));
  }

  /** Chi tiết Trip: xe, Round, Guide theo Xe × Round */
  @Get('trips/:id')
  @Roles('ADMIN', 'GUIDE')
  detail(
    @Param('id') id: string,
    @CurrentUser() user: JwtPayload,
  ): Promise<TripDetailResponse> {
    return this.rounds.tripDetail(id, actorOf(user));
  }

  /** App Guide: các Trip mình được phân công */
  @Get('me/trips')
  @Roles('GUIDE', 'ADMIN')
  myTrips(@CurrentUser() user: JwtPayload): Promise<MyTripItem[]> {
    return this.rounds.myTrips(user.sub);
  }

  @Get('trips/:id/rounds')
  @Roles('ADMIN', 'GUIDE')
  list(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.rounds.listForTrip(id, actorOf(user));
  }
}
