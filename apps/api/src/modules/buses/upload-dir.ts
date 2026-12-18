import { resolve } from 'node:path';

/**
 * Thư mục lưu file tải lên (ảnh xe). Mặc định `<thư mục chạy API>/uploads`.
 * Chạy nhiều instance API (docker-compose.scale.yml) thì mọi instance phải dùng chung thư mục này (volume).
 * Được phục vụ tĩnh tại /api/uploads/… (app.setup.ts).
 */
export function uploadDir(): string {
  return resolve(process.env.UPLOAD_DIR || 'uploads');
}

export const UPLOAD_URL_PREFIX = '/api/uploads';
