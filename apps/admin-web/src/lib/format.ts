/** Hàm định dạng hiển thị dùng chung cho mọi trang Admin Web */

/** "2026-10-15" (hoặc ISO) → "15/10/2026"; rỗng → `empty` */
export function formatYmd(value: string | null | undefined, empty = '—'): string {
  if (!value) return empty;
  const [y, m, d] = value.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

/** ISO → "08:30 15/10/2026" theo giờ Việt Nam */
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(iso));
}

/** ISO → "08:30" */
export function formatTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));
}

/** "0901234567" → "0901 234 567" */
export function formatPhone(phone: string | null | undefined): string {
  if (!phone) return '';
  return phone.replace(/^(\d{4})(\d{3})(\d{3})$/, '$1 $2 $3');
}

/** Rút gọn link Sheet: docs.google.com/spreadsheets/d/1AbC…/edit */
export function shortSheetUrl(url: string): string {
  return url
    .replace(/^https?:\/\//, '')
    .replace(/(\/spreadsheets\/d\/)([\w-]{6})[\w-]+/, '$1$2…')
    .replace(/[?#].*$/, '');
}

/** Chữ cái cột kiểu bảng tính: 0 → A, 25 → Z, 26 → AA */
export function columnLetter(index: number): string {
  let n = index + 1;
  let s = '';
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}
