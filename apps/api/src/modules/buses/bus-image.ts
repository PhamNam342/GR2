import { BUS_IMAGE_MAX_BYTES } from '@tour/shared';

export type BusImageExt = 'jpg' | 'png' | 'webp';

/**
 * Nhận diện ảnh theo nội dung file (magic bytes), không tin Content-Type / tên file trình duyệt gửi.
 * Trả phần mở rộng để lưu, hoặc null nếu không phải JPEG / PNG / WebP.
 */
export function detectImage(buf: Buffer): BusImageExt | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff)
    return 'jpg';
  if (
    buf.length >= 8 &&
    buf
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return 'png';
  }
  if (
    buf.length >= 12 &&
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'webp';
  }
  return null;
}

export { BUS_IMAGE_MAX_BYTES };
