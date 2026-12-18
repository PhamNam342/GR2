import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import type {
  CreateTripResponse,
  TripListResponse,
  TripSheetResult,
} from '@tour/shared';
import {
  CurrentUser,
  type JwtPayload,
} from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../common/guards/roles.guard.js';
import { TripsService } from './trips.service.js';

/**
 * Lưu nháp / tạo Trip (README module trips). Chỉ Admin.
 * Body là CreateTripRequest (packages/shared/src/sheet-import.ts) – kiểm tra trong service.
 */
@Controller('trips')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
export class TripsController {
  constructor(private readonly trips: TripsService) {}

  /** Danh sách Trip: ?status=READY&q=hạ long */
  @Get()
  list(
    @Query('status') status?: string,
    @Query('q') q?: string,
  ): Promise<TripListResponse> {
    return this.trips.list({ status, q });
  }

  /** status DRAFT → 201 nháp; READY → 201 Trip + tài khoản Guide mới (mật khẩu tạm, chỉ một lần) */
  @Post()
  create(
    @Body() body: unknown,
    @CurrentUser() user: JwtPayload,
    @Headers('idempotency-key') idempotencyKey?: string,
  ): Promise<CreateTripResponse> {
    return this.trips.create(
      body,
      { userId: user.sub, email: user.email, fullName: user.fullName },
      idempotencyKey,
    );
  }

  @Get(':id/draft')
  getDraft(@Param('id') id: string) {
    return this.trips.getDraft(id);
  }

  @Put(':id/draft')
  updateDraft(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentUser() user: JwtPayload,
  ): Promise<CreateTripResponse> {
    return this.trips.updateDraft(id, body, { userId: user.sub });
  }

  /** Nháp → READY; body trống thì dùng dữ liệu nháp đã lưu */
  @Post(':id/publish')
  @HttpCode(201)
  publish(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentUser() user: JwtPayload,
  ): Promise<CreateTripResponse> {
    return this.trips.publish(id, body, {
      userId: user.sub,
      email: user.email,
      fullName: user.fullName,
    });
  }

  /** Trip nhập thủ công: tạo lại Google Sheet khi lần tạo đầu bị lỗi */
  @Post(':id/sheet')
  @HttpCode(200)
  retrySheet(
    @Param('id') id: string,
    @CurrentUser() user: JwtPayload,
  ): Promise<TripSheetResult> {
    return this.trips.retrySheet(id, { userId: user.sub, email: user.email });
  }

  /** Chỉ xóa nháp; Trip đã tạo thì chuyển CANCELLED (làm sau) */
  @Delete(':id')
  @HttpCode(204)
  async remove(@Param('id') id: string): Promise<void> {
    await this.trips.removeDraft(id);
  }
}
