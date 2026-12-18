import {
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  BUS_IMAGE_MAX_BYTES,
  type BusListItem,
  type BusListResponse,
} from '@tour/shared';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../common/guards/roles.guard.js';
import { BusesService } from './buses.service.js';

/** Danh mục xe + ảnh xe. Chỉ Admin. */
@Controller('buses')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
export class BusesController {
  constructor(private readonly buses: BusesService) {}

  /** ?q= tìm theo biển số, mã xe trong Trip (BUS01) hoặc mã Trip */
  @Get()
  list(@Query('q') q?: string): Promise<BusListResponse> {
    return this.buses.list(q);
  }

  @Get(':busId')
  get(@Param('busId') busId: string): Promise<BusListItem> {
    return this.buses.get(busId);
  }

  /** multipart/form-data, trường "image": JPG / PNG / WebP, tối đa 5 MB (quá → 413) */
  @Post(':busId/image')
  @UseInterceptors(
    FileInterceptor('image', {
      limits: { fileSize: BUS_IMAGE_MAX_BYTES, files: 1 },
    }),
  )
  setImage(
    @Param('busId') busId: string,
    @UploadedFile() file: { buffer: Buffer } | undefined,
  ): Promise<BusListItem> {
    return this.buses.setImage(busId, file);
  }

  @Delete(':busId/image')
  removeImage(@Param('busId') busId: string): Promise<BusListItem> {
    return this.buses.removeImage(busId);
  }
}
