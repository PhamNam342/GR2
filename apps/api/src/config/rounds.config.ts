import { registerAs } from '@nestjs/config';

const num = (value: string | undefined, fallback: number) =>
  value && Number.isFinite(Number(value)) ? Number(value) : fallback;

/** Mở / đóng Round và trạng thái điểm danh trong Redis (apps/api/src/modules/rounds/README.md) */
export default registerAs('rounds', () => ({
  /** Tự mở Round đúng giờ scheduled_at */
  schedulerEnabled: process.env.ROUND_SCHEDULER_ENABLED !== 'false',
  schedulerIntervalMs: num(process.env.ROUND_SCHEDULER_INTERVAL_MS, 30_000),
  /** Round quá giờ lâu hơn mức này thì không tự mở (vd. Trip tạo sau giờ Round) – Admin mở tay */
  autoOpenGraceMin: num(process.env.ROUND_AUTO_OPEN_GRACE_MIN, 360),
  /** TTL khóa Redis của một Round đang mở (state, stream, chống trùng) – Redis chạy noeviction */
  stateTtlSec: num(process.env.ROUND_STATE_TTL_SEC, 7 * 24 * 3600),
  /** Thời gian giữ khóa khi đóng Round */
  closeLockMs: num(process.env.ROUND_CLOSE_LOCK_MS, 60_000),
}));
