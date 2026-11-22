import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../common/guards/roles.guard.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { RateLimit } from '../../common/rate-limit/rate-limit.decorator.js';
import { SheetPreviewDto } from './dto/sheet-preview.dto.js';
import { SheetsService } from './sheets.service.js';

@Controller('trips')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
export class SheetsController {
  constructor(private readonly sheetsService: SheetsService) {}

  /** Đọc Sheet và trả dữ liệu + lỗi/cảnh báo. Không ghi database. */
  @RateLimit('sheet:preview')
  @Post('sheet-preview')
  @HttpCode(200)
  preview(@Body() dto: SheetPreviewDto) {
    return this.sheetsService.preview(dto);
  }

  /** Email service account – màn hình bước 1 hiển thị "Chia sẻ Sheet cho email này" */
  @Get('sheet-service-account')
  serviceAccount() {
    return { email: this.sheetsService.serviceAccountEmail };
  }
}
