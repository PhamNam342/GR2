import type { NestExpressApplication } from '@nestjs/platform-express';
import { UPLOAD_URL_PREFIX, uploadDir } from './modules/buses/upload-dir.js';

/**
 * Cấu hình HTTP dùng chung cho main.ts và integration test (để test chạy giống production).
 */
export function configureHttpApp(app: NestExpressApplication): void {
  // Lấy đúng IP người dùng khi đứng sau Nginx (rate-limit/README.md mục 7).
  // Mặc định chỉ tin proxy trong mạng nội bộ (Nginx trong Docker), không tin header từ Internet.
  app.set(
    'trust proxy',
    process.env.TRUST_PROXY || 'loopback, linklocal, uniquelocal',
  );

  // Body "Tạo Trip" có thể tới 2.000 hành khách (~0,5 MB) – mặc định của Express chỉ 100 KB
  app.useBodyParser('json', { limit: process.env.API_JSON_LIMIT || '2mb' });

  // Toàn bộ REST API đều bắt đầu bằng tiền tố /api
  app.setGlobalPrefix('api');

  // File tải lên (ảnh xe) – tên file ngẫu nhiên, đổi ảnh là đổi tên → cache lâu được
  app.useStaticAssets(uploadDir(), {
    prefix: `${UPLOAD_URL_PREFIX}/`,
    maxAge: '30d',
    immutable: true,
    index: false,
    dotfiles: 'deny',
    fallthrough: false,
    setHeaders: (res) => res.setHeader('X-Content-Type-Options', 'nosniff'),
  });
}
