import type { SheetPreviewData } from '@tour/shared';
import type { ManualData } from './wizard-context';

export interface LocalIssue {
  severity: 'error' | 'warning';
  message: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizePlate(plate: string): string {
  return plate.toUpperCase().replace(/[\s.-]/g, '');
}

/** SĐT giống server (sheet-text.util normalizePhone): chuẩn hóa về 10 số bắt đầu bằng 0 */
export function normalizePhone(value: string): { phone: string | null; raw: string | null } {
  const raw = value.trim();
  if (!raw) return { phone: null, raw: null };
  let digits = raw.replace(/[\s.\-()]/g, '');
  if (digits.startsWith('+84')) digits = `0${digits.slice(3)}`;
  else if (/^84\d{9}$/.test(digits)) digits = `0${digits.slice(2)}`;
  if (/^\d{9}$/.test(digits) && !digits.startsWith('0')) digits = `0${digits}`;
  return /^0\d{9}$/.test(digits) ? { phone: digits, raw: null } : { phone: null, raw };
}

/**
 * Kiểm tra riêng của màn nhập thủ công (các lỗi mà bảng tính đã tự chặn ở luồng Sheet).
 * Các quy tắc chung (khách chưa có xe, Guide trùng Round, ngoài thời gian Trip…) ở checkReview.
 */
export function checkManual(manual: ManualData, data: SheetPreviewData): LocalIssue[] {
  const issues: LocalIssue[] = [];
  const error = (message: string) => issues.push({ severity: 'error', message });
  const warning = (message: string) => issues.push({ severity: 'warning', message });

  if (manual.rounds.length === 0) error('Chưa có Round nào');
  data.rounds.forEach((r, i) => {
    if (!r.name) error(`Round ${i + 1}: chưa nhập tên`);
    if (!r.startAt) error(`Round ${i + 1}: ngày giờ tự mở chưa đúng dạng dd/MM/yyyy và HH:mm`);
  });
  const times = data.rounds.map(r => r.startAt).filter(Boolean) as string[];
  if (times.some((t, i) => i > 0 && t < times[i - 1])) {
    warning('Giờ tự mở của các Round chưa theo thứ tự tăng dần');
  }

  if (manual.rounds.length > 0 && manual.buses.length === 0) error('Chưa có xe nào');
  const codes = new Map<string, number>();
  const plates = new Map<string, number>();
  manual.buses.forEach((b, i) => {
    const label = b.code.trim() || `Xe dòng ${i + 1}`;
    const code = b.code.trim().toUpperCase();
    if (!code) error(`Xe dòng ${i + 1}: chưa nhập mã xe`);
    else if (code.length > 10) error(`${label}: mã xe tối đa 10 ký tự`);
    else codes.set(code, (codes.get(code) ?? 0) + 1);
    if (!b.plate.trim()) error(`${label}: chưa nhập biển số`);
    else {
      const p = normalizePlate(b.plate);
      plates.set(p, (plates.get(p) ?? 0) + 1);
    }
    if ((b.driverName ?? '').trim().length > 100) error(`${label}: tên tài xế tối đa 100 ký tự`);
    if (normalizePhone(b.driverPhone ?? '').raw)
      error(`${label}: SĐT tài xế không đúng định dạng (10 số, bắt đầu bằng 0)`);
    const cap = Number(b.capacity);
    if (!b.capacity.trim()) error(`${label}: chưa nhập sức chứa`);
    else if (!Number.isInteger(cap) || cap <= 0 || cap > 1000)
      error(`${label}: sức chứa phải là số nguyên dương`);
  });
  for (const [code, n] of codes) if (n > 1) error(`Mã xe ${code} bị trùng`);
  for (const [plate, n] of plates) if (n > 1) error(`Biển số ${plate} bị trùng giữa các xe`);

  for (const g of manual.guides) {
    if (!EMAIL_RE.test(g.email)) error(`Email Guide "${g.email}" không hợp lệ`);
    if (!g.fullName.trim()) error(`Guide ${g.email}: chưa có họ tên`);
  }

  const passengerCodes = new Map<string, number>();
  data.passengers.forEach((p, i) => {
    const label = p.code || `Khách dòng ${i + 1}`;
    if (!p.code) error(`Khách dòng ${i + 1}: chưa nhập mã`);
    else passengerCodes.set(p.code, (passengerCodes.get(p.code) ?? 0) + 1);
    if (!p.fullName.trim()) error(`${label}: chưa nhập họ tên`);
    if (p.phoneRaw) warning(`${label}: số điện thoại "${p.phoneRaw}" không đúng định dạng`);
  });
  for (const [code, n] of passengerCodes) if (n > 1) error(`Mã khách ${code} bị trùng`);
  const missingPhone = data.passengers.filter(p => p.joining && !p.phone && !p.phoneRaw).length;
  if (missingPhone > 0)
    warning(`${missingPhone} hành khách chưa có số điện thoại – Guide sẽ không gọi được`);

  return issues;
}

/**
 * Dán từ Excel / Google Sheet: mỗi dòng một khách, các cột cách nhau bởi Tab (hoặc ; ,).
 * Thứ tự cột: [Mã] · Họ tên · SĐT · Xe dự kiến · Ghi chú. Bỏ dòng tiêu đề nếu có.
 */
export function parsePastedPassengers(
  text: string,
  busCodes: string[],
): Array<{
  code: string | null;
  fullName: string;
  phone: string;
  busCode: string | null;
  note: string;
}> {
  const lines = text
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean);
  const rows: ReturnType<typeof parsePastedPassengers> = [];
  for (const line of lines) {
    const cells = (line.includes('\t') ? line.split('\t') : line.split(/[;,]/)).map(c => c.trim());
    if (/^(mã|họ tên|họ và tên|stt)$/i.test(cells[0] ?? '')) continue;
    // Cột đầu là mã nếu không có khoảng trắng và ngắn (P001, KH-12…)
    const hasCode =
      cells.length > 1 && /^[\w-]{1,20}$/.test(cells[0]) && !/^\d{9,}$/.test(cells[0]);
    const [code, fullName, phone, bus, note] = hasCode ? cells : ['', ...cells];
    if (!fullName) continue;
    const busCode = busCodes.find(b => b === (bus ?? '').toUpperCase()) ?? null;
    rows.push({
      code: code ? code.toUpperCase() : null,
      fullName,
      phone: phone ?? '',
      busCode,
      note: note ?? '',
    });
  }
  return rows;
}
