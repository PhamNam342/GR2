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
  RoundSnapshotResponse,
  RoundTransitionResponse,
} from '@tour/shared';
import { actorOf } from '../../common/access/access-actor.js';
import {
  CurrentUser,
  type JwtPayload,
} from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../common/guards/roles.guard.js';
import { RoundsService } from './rounds.service.js';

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
}
