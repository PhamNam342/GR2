/**
 * Hàm xử lý chuỗi dùng cho đọc Sheet (README mục 6).
 */

/** Bỏ dấu, viết thường, gộp khoảng trắng – dùng so tên tab và tiêu đề cột */
export function normalizeName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function sameName(a: string, b: string): boolean {
  return normalizeName(a) === normalizeName(b);
}

/** trim + gộp khoảng trắng; chuỗi rỗng → null */
export function cleanText(value: string | undefined): string | null {
  const text = (value ?? '').replace(/\s+/g, ' ').trim();
  return text === '' ? null : text;
}

/** Mã hành khách / mã xe: viết hoa, bỏ khoảng trắng */
export function cleanCode(value: string | undefined): string | null {
  const text = cleanText(value);
  return text ? text.replace(/\s+/g, '').toUpperCase() : null;
}

export function cleanEmail(value: string | undefined): string | null {
  const text = cleanText(value);
  return text ? text.replace(/\s+/g, '').toLowerCase() : null;
}

/**
 * Biển số: viết hoa, bỏ khoảng trắng, dấu chấm, gạch ngang – để "29B-123.45" và "29b 12345"
 * là cùng một xe (khóa tìm trong bảng buses, docs/database.md mục 4.3).
 */
export function normalizePlate(
  value: string | null | undefined,
): string | null {
  const text = (value ?? '').replace(/[\s.-]/g, '').toUpperCase();
  return text === '' ? null : text;
}

/**
 * Cột "Không tham gia Round": danh sách thứ tự Round, ví dụ "2, 3", "Round 2; R3", "2 và 3".
 * Trả các số hợp lệ (không trùng, tăng dần) và các phần không hiểu được.
 */
export function parseRoundList(value: string | undefined): {
  orders: number[];
  invalid: string[];
} {
  const text = cleanText(value);
  if (!text) return { orders: [], invalid: [] };
  const orders = new Set<number>();
  const invalid: string[] = [];
  for (const part of normalizeName(text).split(/[,;/]|\s+va\s+|\s+/)) {
    const token = part.trim();
    if (!token || token === 'round' || token === 'r') continue;
    const m = /^(?:round|r)?(\d+)$/.exec(token);
    const n = m ? Number(m[1]) : 0;
    if (n > 0) orders.add(n);
    else invalid.push(token);
  }
  return { orders: [...orders].sort((a, b) => a - b), invalid };
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

/**
 * Chuẩn hóa SĐT Việt Nam: bỏ ký tự phân cách, +84/84 → 0, 9 số thì thêm 0 đầu
 * (Sheet hay mất số 0 khi ô định dạng số). Hợp lệ khi đúng 10 số bắt đầu bằng 0.
 */
export function normalizePhone(value: string | undefined): {
  phone: string | null;
  raw: string | null;
  valid: boolean;
} {
  const raw = cleanText(value);
  if (!raw) return { phone: null, raw: null, valid: true };

  let digits = raw.replace(/[\s.\-()]/g, '');
  if (digits.startsWith('+84')) digits = `0${digits.slice(3)}`;
  else if (/^84\d{9}$/.test(digits)) digits = `0${digits.slice(2)}`;
  if (/^\d{9}$/.test(digits) && !digits.startsWith('0')) digits = `0${digits}`;

  const valid = /^0\d{9}$/.test(digits);
  return { phone: valid ? digits : null, raw, valid };
}

const TRUE_VALUES = new Set([
  'true',
  'x',
  'co',
  'yes',
  'y',
  '1',
  'v',
  '✓',
  '✔',
]);
const FALSE_VALUES = new Set(['false', 'khong', 'no', 'n', '0', '-']);

/** Cột "Tham gia": trống = có tham gia. Trả null nếu không hiểu giá trị */
export function parseJoining(value: string | undefined): boolean | null {
  const text = normalizeName(value ?? '');
  if (text === '' || TRUE_VALUES.has(text)) return true;
  if (FALSE_VALUES.has(text)) return false;
  return null;
}

/** Số nguyên dương; null nếu trống hoặc sai */
export function parsePositiveInteger(value: string | undefined): number | null {
  const text = (value ?? '').replace(/[\s.,]/g, '');
  if (!/^\d+$/.test(text)) return null;
  const n = Number(text);
  return n > 0 ? n : null;
}

const VN_OFFSET_HOURS = 7;

/**
 * Thời gian theo giờ Việt Nam → ISO UTC.
 * Nhận "dd/MM/yyyy HH:mm", "d/M/yyyy H:mm", "dd-MM-yyyy HH:mm", "yyyy-MM-dd HH:mm" (giây tùy chọn).
 */
export function parseVnDateTime(value: string | undefined): string | null {
  const text = cleanText(value);
  if (!text) return null;

  let y: number, mo: number, d: number, h: number, mi: number;
  let m =
    /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})[ T]+(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(
      text,
    );
  if (m) {
    [d, mo, y, h, mi] = [m[1], m[2], m[3], m[4], m[5]].map(Number);
  } else {
    m = /^(\d{4})-(\d{1,2})-(\d{1,2})[ T]+(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(
      text,
    );
    if (!m) return null;
    [y, mo, d, h, mi] = [m[1], m[2], m[3], m[4], m[5]].map(Number);
  }

  if (mo < 1 || mo > 12 || d < 1 || h > 23 || mi > 59) return null;
  const local = new Date(Date.UTC(y, mo - 1, d, h, mi));
  // Chặn ngày không tồn tại như 31/02 (Date tự cuộn sang tháng sau)
  if (local.getUTCMonth() !== mo - 1 || local.getUTCDate() !== d) return null;
  return new Date(local.getTime() - VN_OFFSET_HOURS * 3600_000).toISOString();
}

/**
 * Ngày của Trip (bước 1): "dd/MM/yyyy" hoặc "yyyy-MM-dd".
 * Trả mốc đầu ngày / cuối ngày theo giờ Việt Nam dạng ms.
 */
export function parseVnDateRange(
  value: string | undefined,
  edge: 'start' | 'end',
): number | null {
  const text = cleanText(value);
  if (!text) return null;
  const time = edge === 'start' ? '00:00' : '23:59';
  const iso = parseVnDateTime(`${text} ${time}`);
  if (!iso) return null;
  return new Date(iso).getTime() + (edge === 'end' ? 59_999 : 0);
}

/** Tách spreadsheetId từ link Google Sheet (chỉ nhận docs.google.com) */
export function parseSpreadsheetId(input: string | undefined): string | null {
  const text = (input ?? '').trim();
  if (/^[a-zA-Z0-9-_]{25,}$/.test(text)) return text;

  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.hostname !== 'docs.google.com')
    return null;
  const m = /^\/spreadsheets\/d\/([a-zA-Z0-9-_]{20,})/.exec(url.pathname);
  return m ? m[1] : null;
}
