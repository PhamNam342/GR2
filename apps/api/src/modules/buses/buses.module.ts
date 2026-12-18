import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthModule } from '../auth/auth.module.js';
import { BusesController } from './buses.controller.js';
import { BusesService } from './buses.service.js';
import {
  CloudinaryImageStorage,
  IMAGE_STORAGE,
  type ImageStorage,
  LocalImageStorage,
} from './image-storage.js';

@Module({
  imports: [AuthModule],
  controllers: [BusesController],
  providers: [
    BusesService,
    LocalImageStorage,
    CloudinaryImageStorage,
    {
      // Có khóa Cloudinary (hoặc IMAGE_STORAGE=cloudinary) → Cloudinary, không thì lưu đĩa
      provide: IMAGE_STORAGE,
      inject: [ConfigService, LocalImageStorage, CloudinaryImageStorage],
      useFactory: (
        config: ConfigService,
        local: LocalImageStorage,
        cloudinary: CloudinaryImageStorage,
      ): ImageStorage =>
        config.get('uploads.driver') === 'cloudinary' ? cloudinary : local,
    },
  ],
})
export class BusesModule {}
