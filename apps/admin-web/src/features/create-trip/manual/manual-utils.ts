/** Hàm phụ cho bước 2b – Nhập thủ công */

import type { SheetPassenger } from '@tour/shared';

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function uid(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/** Round mới mặc định sau Round trước 2 tiếng (không vượt 23:00) */
export function laterTime(time: string): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!m) return time;
  const hour = Math.min(Number(m[1]) + 2, 23);
  return `${String(hour).padStart(2, '0')}:${m[2]}`;
}

/** P001, P002… không trùng mã đã có */
export function nextPassengerCode(existing: SheetPassenger[], offset = 0): string {
  const used = new Set(existing.map(p => p.code));
  let n = existing.length + 1 + offset;
  let code = `P${String(n).padStart(3, '0')}`;
  while (used.has(code)) {
    n += 1;
    code = `P${String(n).padStart(3, '0')}`;
  }
  return code;
}
