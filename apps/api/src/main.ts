import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  // Lấy đúng IP người dùng khi đứng sau Nginx (rate-limit/README.md mục 7).
  // Mặc định chỉ tin proxy trong mạng nội bộ (Nginx trong Docker), không tin header từ Internet.
  app.set(
    'trust proxy',
    process.env.TRUST_PROXY || 'loopback, linklocal, uniquelocal',
  );

  // Toàn bộ REST API đều bắt đầu bằng tiền tố /api
  app.setGlobalPrefix('api');
  app.enableCors();

  const port = process.env.API_PORT || 3000;
  await app.listen(port);
  console.log(
    `🚀 Tour Coordinator API đang chạy tại: http://localhost:${port}/api`,
  );
}
bootstrap();
