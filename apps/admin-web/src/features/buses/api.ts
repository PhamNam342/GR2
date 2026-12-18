// Web chỉ import kiểu từ @tour/shared (gói build CommonJS, Vite dev không đọc được giá trị)
import type { BusListItem, BusListResponse } from '@tour/shared';
import { apiFetch } from '../../lib/api';

/** Giống BUS_IMAGE_TYPES / BUS_IMAGE_MAX_BYTES trong @tour/shared – API kiểm tra lại */
const BUS_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const BUS_IMAGE_MAX_BYTES = 5 * 1024 * 1024;

export const listBuses = (q?: string) =>
  apiFetch<BusListResponse>(`/api/buses${q ? `?q=${encodeURIComponent(q)}` : ''}`);

export function uploadBusImage(busId: string, file: File) {
  const body = new FormData();
  body.append('image', file);
  return apiFetch<BusListItem>(`/api/buses/${busId}/image`, { method: 'POST', body });
}

export const removeBusImage = (busId: string) =>
  apiFetch<BusListItem>(`/api/buses/${busId}/image`, { method: 'DELETE' });

/** Kiểm tra trước khi gửi (API kiểm tra lại theo nội dung file) */
export function checkImageFile(file: File): string | null {
  if (!BUS_IMAGE_TYPES.includes(file.type)) {
    return 'Chỉ nhận ảnh JPG, PNG hoặc WebP';
  }
  if (file.size > BUS_IMAGE_MAX_BYTES) {
    return `Ảnh ${(file.size / 1024 / 1024).toFixed(1)} MB – tối đa ${BUS_IMAGE_MAX_BYTES / 1024 / 1024} MB`;
  }
  return null;
}

/** "29B12345" → "29B-123.45", "51F1234" → "51F-1234"; biển khác giữ nguyên */
export function formatPlate(plate: string): string {
  const five = /^(\d{2}[A-Z]{1,2}\d?)(\d{3})(\d{2})$/.exec(plate);
  if (five) return `${five[1]}-${five[2]}.${five[3]}`;
  const four = /^(\d{2}[A-Z]{1,2}\d?)(\d{4})$/.exec(plate);
  if (four) return `${four[1]}-${four[2]}`;
  return plate;
}

/**
 * Ảnh trên Cloudinary: thêm biến đổi vào URL để tải bản vừa khung (đỡ dung lượng),
 * vd. "c_fill,w_480,h_360". Ảnh lưu trên đĩa API thì giữ nguyên.
 */
export function imageVariant(url: string, transform: string): string {
  return url.includes('res.cloudinary.com/')
    ? url.replace('/image/upload/', `/image/upload/${transform},f_auto,q_auto/`)
    : url;
}
