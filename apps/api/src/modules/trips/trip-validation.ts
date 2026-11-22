import {
  SHEET_TABS,
  type SheetIssue,
  type SheetPreviewData,
} from '@tour/shared';
import { parseSpreadsheetId } from '../sheets/sheet-text.util.js';
import { validateSheet } from '../sheets/sheet-validator.js';
import type { ParsedCreateTrip } from './create-trip.schema.js';

export const TRIP_FIELD_MAX = { name: 150, code: 30, sheetUrl: 500 } as const;

/**
 * Ngày của Trip ở bước 1: "dd/MM/yyyy" (hoặc "yyyy-MM-dd") → "yyyy-MM-dd" cho cột DATE.
 * null nếu trống hoặc sai (kể cả ngày không tồn tại như 31/02).
 */
export function toIsoDate(value: string | null | undefined): string | null {
  const text = (value ?? '').trim();
  let y: number, mo: number, d: number;
  let m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(text);
  if (m) [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  else {
    m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
    if (!m) return null;
    [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  }
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (
    date.getUTCFullYear() !== y ||
    date.getUTCMonth() !== mo - 1 ||
    date.getUTCDate() !== d
  )
    return null;
  return date.toISOString().slice(0, 10);
}

/** Cột trips đã chuẩn hóa từ phần `trip` của body */
export interface TripColumns {
  name: string;
  code: string | null;
  startDate: string | null;
  endDate: string | null;
  sheetUrl: string | null;
  sheetSpreadsheetId: string | null;
}

export function toTripColumns(trip: ParsedCreateTrip['trip']): TripColumns {
  let startDate = toIsoDate(trip.startDate);
  let endDate = toIsoDate(trip.endDate);
  // Nháp có thể nhập dở: ngày sai thứ tự thì chưa lưu vào cột (vẫn còn trong draft_data)
  if (!startDate || !endDate || endDate < startDate) {
    startDate = null;
    endDate = null;
  }
  const sheetUrl = trip.sheetUrl || null;
  return {
    name: trip.name,
    code: trip.code || null,
    startDate,
    endDate,
    sheetUrl,
    sheetSpreadsheetId: sheetUrl ? parseSpreadsheetId(sheetUrl) : null,
  };
}

const TRIP_TAB = 'Thông tin Trip';

/**
 * Kiểm tra phần thông tin Trip (bước 1). Nháp chỉ cần tên; "Tạo Trip" cần đủ.
 */
export function validateTripInfo(
  trip: ParsedCreateTrip['trip'],
  status: 'DRAFT' | 'READY',
): SheetIssue[] {
  const issues: SheetIssue[] = [];
  const error = (i: Omit<SheetIssue, 'severity' | 'tab'>) =>
    issues.push({ severity: 'ERROR', tab: TRIP_TAB, ...i });

  if (!trip.name) {
    error({
      code: 'TRIP_NAME_EMPTY',
      column: 'Tên Trip',
      message: 'Chưa nhập tên Trip',
    });
  } else if (trip.name.length > TRIP_FIELD_MAX.name) {
    error({
      code: 'FIELD_TOO_LONG',
      column: 'Tên Trip',
      message: `Tên Trip dài ${trip.name.length} ký tự, tối đa ${TRIP_FIELD_MAX.name}`,
    });
  }
  if (trip.code.length > TRIP_FIELD_MAX.code) {
    error({
      code: 'FIELD_TOO_LONG',
      column: 'Mã Trip',
      message: `Mã Trip dài ${trip.code.length} ký tự, tối đa ${TRIP_FIELD_MAX.code}`,
    });
  }
  if ((trip.sheetUrl ?? '').length > TRIP_FIELD_MAX.sheetUrl) {
    error({
      code: 'FIELD_TOO_LONG',
      column: 'Link Sheet',
      message: `Link Sheet dài quá ${TRIP_FIELD_MAX.sheetUrl} ký tự`,
    });
  }
  if (status === 'DRAFT') return issues;

  if (!trip.code) {
    error({
      code: 'TRIP_CODE_EMPTY',
      column: 'Mã Trip',
      message: 'Chưa nhập mã Trip',
    });
  }
  const start = toIsoDate(trip.startDate);
  const end = toIsoDate(trip.endDate);
  if (!start) {
    error({
      code: 'TRIP_DATE_INVALID',
      column: 'Ngày bắt đầu',
      message: 'Ngày bắt đầu phải có dạng dd/MM/yyyy',
    });
  }
  if (!end) {
    error({
      code: 'TRIP_DATE_INVALID',
      column: 'Ngày kết thúc',
      message: 'Ngày kết thúc phải có dạng dd/MM/yyyy',
    });
  }
  if (start && end && end < start) {
    error({
      code: 'TRIP_DATE_INVALID',
      column: 'Ngày kết thúc',
      message: 'Ngày kết thúc trước ngày bắt đầu',
    });
  }
  if (trip.sheetUrl && !parseSpreadsheetId(trip.sheetUrl)) {
    error({
      code: 'TRIP_SHEET_URL_INVALID',
      column: 'Link Sheet',
      message: 'Link không phải Google Sheet',
    });
  }
  return issues;
}

/**
 * Kiểm tra đầy đủ trước khi "Tạo Trip": thông tin Trip + toàn bộ quy tắc của bước đọc Sheet
 * (dùng lại validateSheet) + các điều kiện chỉ cần khi ghi database.
 * Trả về cả lỗi và cảnh báo; có lỗi thì không được tạo.
 */
export function validateForCreate(req: ParsedCreateTrip): SheetIssue[] {
  const issues = validateTripInfo(req.trip, 'READY');
  const data: SheetPreviewData = {
    passengers: req.passengers,
    buses: req.buses,
    rounds: req.rounds,
    guides: req.guides,
    assignments: req.assignments,
  };

  for (const [key, list] of [
    ['passengers', data.passengers],
    ['buses', data.buses],
    ['rounds', data.rounds],
  ] as const) {
    if (list.length === 0) {
      issues.push({
        severity: 'ERROR',
        code: 'SHEET_TAB_EMPTY',
        tab: SHEET_TABS[key],
        message: `Chưa có dữ liệu ${SHEET_TABS[key]}`,
      });
    }
  }
  if (data.passengers.length > 0 && !data.passengers.some((p) => p.joining)) {
    issues.push({
      severity: 'ERROR',
      code: 'TRIP_NO_JOINING_PASSENGER',
      tab: SHEET_TABS.passengers,
      message: 'Chưa có hành khách nào tham gia',
    });
  }
  for (const r of data.rounds) {
    if (!r.startAt) {
      issues.push({
        severity: 'ERROR',
        code: 'ROUND_TIME_INVALID',
        tab: SHEET_TABS.rounds,
        row: r.row,
        column: 'Thời gian',
        message: `${r.name} chưa có thời gian hợp lệ`,
      });
    }
  }

  for (const issue of validateSheet(data, {
    tripStartDate: req.trip.startDate,
    tripEndDate: req.trip.endDate,
  })) {
    // Đọc Sheet chỉ cảnh báo (còn sửa được ở bước 3); ghi database thì bắt buộc có xe
    issues.push(
      issue.code === 'PASSENGER_BUS_EMPTY'
        ? {
            ...issue,
            severity: 'ERROR',
            message: `${issue.message} – xếp xe trước khi tạo Trip`,
          }
        : issue,
    );
  }
  return issues;
}

export const hasErrors = (issues: SheetIssue[]) =>
  issues.some((i) => i.severity === 'ERROR');
