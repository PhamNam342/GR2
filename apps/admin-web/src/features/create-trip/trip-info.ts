import type { TripInfo } from './wizard-context';
import { parseVnDate } from './review-checks';

export type TripInfoErrors = Partial<Record<keyof TripInfo, string>>;

const SHEET_URL_RE = /docs\.google\.com\/spreadsheets\/d\/[\w-]{20,}/;

/** Kiểm tra bước 1 trước khi sang bước sau (server vẫn kiểm tra lại khi tạo Trip) */
export function validateTripInfo(trip: TripInfo, mode: 'sheet' | 'manual'): TripInfoErrors {
  const errors: TripInfoErrors = {};
  if (!trip.name.trim()) errors.name = 'Vui lòng nhập tên Trip';
  else if (trip.name.trim().length > 150) errors.name = 'Tối đa 150 ký tự';
  if (!trip.code.trim()) errors.code = 'Vui lòng nhập mã Trip';
  else if (trip.code.trim().length > 30) errors.code = 'Tối đa 30 ký tự';
  const start = parseVnDate(trip.startDate, 'start');
  const end = parseVnDate(trip.endDate, 'end');
  if (start === null) errors.startDate = 'Định dạng dd/MM/yyyy';
  if (end === null) errors.endDate = 'Định dạng dd/MM/yyyy';
  else if (start !== null && end < start) errors.endDate = `Phải từ ${trip.startDate} trở đi`;
  if (mode === 'sheet') {
    if (!trip.sheetUrl.trim()) errors.sheetUrl = 'Dán link Google Sheet';
    else if (!SHEET_URL_RE.test(trip.sheetUrl)) {
      errors.sheetUrl = /docs\.google\.com\/document/.test(trip.sheetUrl)
        ? 'Đây là link Google Docs, không phải Google Sheet'
        : 'Link không phải Google Sheet';
    }
  }
  return errors;
}
