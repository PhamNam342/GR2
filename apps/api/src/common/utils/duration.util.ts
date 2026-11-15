const UNIT_SECONDS: Record<string, number> = {
  s: 1,
  m: 60,
  h: 3600,
  d: 86400,
};

/**
 * Đổi chuỗi thời lượng kiểu "15m", "12h", "7d", "30s" hoặc "900" sang số giây.
 * Giá trị không hợp lệ hoặc rỗng thì trả về fallbackSec.
 */
export function parseDurationToSeconds(
  value: string | number | undefined | null,
  fallbackSec: number,
): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value > 0
      ? Math.floor(value)
      : fallbackSec;
  }
  if (!value) return fallbackSec;

  const match = /^(\d+)\s*([smhd])?$/i.exec(value.trim());
  if (!match) return fallbackSec;

  const amount = Number(match[1]);
  const unit = (match[2] ?? 's').toLowerCase();
  const seconds = amount * UNIT_SECONDS[unit];
  return seconds > 0 ? seconds : fallbackSec;
}

/**
 * Đọc số nguyên dương từ biến môi trường, sai định dạng thì dùng giá trị mặc định.
 */
export function parsePositiveInt(
  value: string | undefined,
  fallback: number,
): number {
  const n = Number.parseInt(value ?? '', 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}
