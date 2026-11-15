import { registerAs } from '@nestjs/config';
import {
  parseDurationToSeconds,
  parsePositiveInt,
} from '../common/utils/duration.util.js';

export const DEFAULT_ACCESS_SECRET =
  'tour_secret_access_key_change_in_production';
export const DEFAULT_REFRESH_SECRET =
  'tour_secret_refresh_key_change_in_production';

export default registerAs('jwt', () => {
  const accessTtl = process.env.JWT_ACCESS_TTL || '15m';
  // JWT_REFRESH_TTL (cũ) vẫn được dùng làm mặc định cho Guide
  const refreshTtlGuide =
    process.env.JWT_REFRESH_TTL_GUIDE || process.env.JWT_REFRESH_TTL || '7d';
  const refreshTtlAdmin = process.env.JWT_REFRESH_TTL_ADMIN || '12h';

  return {
    accessSecret: process.env.JWT_ACCESS_SECRET || DEFAULT_ACCESS_SECRET,
    refreshSecret: process.env.JWT_REFRESH_SECRET || DEFAULT_REFRESH_SECRET,
    accessTtl,
    refreshTtl: refreshTtlGuide,
    accessTtlSec: parseDurationToSeconds(accessTtl, 15 * 60),
    refreshTtlGuideSec: parseDurationToSeconds(refreshTtlGuide, 7 * 86400),
    refreshTtlAdminSec: parseDurationToSeconds(refreshTtlAdmin, 12 * 3600),
    // Thời gian ân hạn khi client gửi lại refresh token vừa bị thay (README mục 4.3)
    refreshGraceSec: parsePositiveInt(process.env.REFRESH_GRACE_SEC, 30),
    // Hiệu lực của xác thực lại cho thao tác nhạy cảm (README mục 6.5)
    reauthTtlSec: parsePositiveInt(process.env.REAUTH_TTL_SEC, 300),
    refreshCookieName: process.env.REFRESH_COOKIE_NAME || 'tour_rt',
  };
});
