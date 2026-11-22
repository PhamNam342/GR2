import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { configureHttpApp } from './app.setup.js';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  configureHttpApp(app);
  app.enableCors();

  const port = process.env.API_PORT || 3000;
  await app.listen(port);
  console.log(
    `🚀 Tour Coordinator API đang chạy tại: http://localhost:${port}/api`,
  );
}
void bootstrap();
