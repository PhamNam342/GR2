import type { CreateTripRequest } from '@tour/shared';
import { z } from 'zod';
import { SHEET_LIMITS } from '../sheets/sheet-parser.js';
import {
  cleanCode,
  cleanEmail,
  cleanText,
  normalizePhone,
} from '../sheets/sheet-text.util.js';

/**
 * Kiểm tra HÌNH DẠNG body của POST /api/trips (kiểu, độ dài tối đa thô, số dòng).
 * Quy tắc nghiệp vụ (trùng mã, xe không tồn tại...) do validateSheet + validateTripInfo xử lý
 * để trả về danh sách issue giống bước đọc Sheet. Chuỗi được chuẩn hóa giống parser.
 */
const text = (max: number) =>
  z
    .string()
    .max(max)
    .transform((v) => cleanText(v) ?? '');
const optionalText = (max: number) =>
  z
    .string()
    .max(max)
    .nullish()
    .transform((v) => cleanText(v ?? undefined));
const code = (max: number) =>
  z
    .string()
    .max(max)
    .transform((v) => cleanCode(v) ?? '');
const row = z.number().int().min(0).max(100_000);

const passenger = z.object({
  row,
  code: code(100),
  fullName: text(300),
  phone: optionalText(30),
  phoneRaw: optionalText(100).optional(),
  busCode: z
    .string()
    .max(100)
    .nullish()
    .transform((v) => cleanCode(v ?? undefined)),
  note: optionalText(1000),
  joining: z.boolean(),
  excusedRounds: z
    .array(z.number().int().positive().max(1000))
    .max(SHEET_LIMITS.rounds)
    .optional()
    .transform((v) => [...new Set(v ?? [])].sort((a, b) => a - b)),
});

const bus = z
  .object({
    row,
    code: code(100),
    plate: optionalText(100),
    capacity: z.number().int().positive().max(1000).nullable(),
    note: optionalText(1000),
    // Tài xế (tùy chọn; nháp cũ không có các trường này)
    driverName: optionalText(300),
    driverPhone: optionalText(30),
    driverPhoneRaw: optionalText(100).optional(),
  })
  // SĐT tài xế chuẩn hóa lại ở server; sai định dạng → bỏ, giữ giá trị gốc để cảnh báo
  .transform((b) => {
    const raw = b.driverPhone ?? b.driverPhoneRaw ?? null;
    const phone = normalizePhone(raw ?? undefined);
    return {
      ...b,
      driverPhone: phone.phone,
      driverPhoneRaw: phone.valid ? null : phone.raw,
    };
  });

const round = z.object({
  row,
  order: z.number().int().positive().max(1000),
  name: text(300),
  startAt: z.string().datetime().nullable(),
  startAtRaw: optionalText(100).optional(),
  note: optionalText(1000),
});

const guide = z.object({
  row,
  email: z
    .string()
    .max(300)
    .transform((v) => cleanEmail(v) ?? ''),
  fullName: text(300),
  phone: optionalText(30),
  // Trạng thái tài khoản luôn được tính lại ở server
  account: z.string().optional(),
});

const assignment = z.object({
  row,
  busCode: code(100),
  roundOrder: z.number().int().positive().max(1000),
  guideEmail: z
    .string()
    .max(300)
    .transform((v) => cleanEmail(v) ?? ''),
});

export const createTripSchema = z.object({
  status: z.enum(['DRAFT', 'READY']),
  trip: z.object({
    name: text(500),
    code: z
      .string()
      .max(100)
      .transform((v) => cleanCode(v) ?? ''),
    startDate: z
      .string()
      .max(30)
      .transform((v) => v.trim()),
    endDate: z
      .string()
      .max(30)
      .transform((v) => v.trim()),
    sheetUrl: optionalText(1000),
  }),
  passengers: z.array(passenger).max(SHEET_LIMITS.passengers),
  buses: z.array(bus).max(SHEET_LIMITS.buses),
  rounds: z.array(round).max(SHEET_LIMITS.rounds),
  guides: z.array(guide).max(SHEET_LIMITS.guides),
  assignments: z
    .array(assignment)
    .max(SHEET_LIMITS.buses * SHEET_LIMITS.rounds),
});

/** Body đã chuẩn hóa – cùng hình dạng CreateTripRequest */
export type ParsedCreateTrip = CreateTripRequest;

export type ParseBodyResult =
  | { ok: true; value: ParsedCreateTrip }
  | { ok: false; details: { path: string; message: string }[] };

export function parseCreateTripBody(body: unknown): ParseBodyResult {
  const result = createTripSchema.safeParse(body);
  if (!result.success) {
    return {
      ok: false,
      details: result.error.issues.slice(0, 20).map((i) => ({
        path: i.path.join('.'),
        message: i.message,
      })),
    };
  }
  const v = result.data;
  return {
    ok: true,
    value: {
      ...v,
      passengers: v.passengers.map((p) => ({
        ...p,
        phoneRaw: p.phoneRaw ?? null,
      })),
      rounds: v.rounds.map((r) => ({ ...r, startAtRaw: r.startAtRaw ?? null })),
      guides: v.guides.map((g) => ({ ...g, account: 'UNKNOWN' as const })),
    },
  };
}
