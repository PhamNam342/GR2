import { registerAs } from '@nestjs/config';
import { parsePositiveInt } from '../common/utils/duration.util.js';

export type RateLimitPolicyName =
  | 'login:ip'
  | 'login:fail'
  | 'refresh'
  | 'api:user'
  | 'api:anon'
  | 'webhook'
  | 'sheet:preview';

export interface RateLimitPolicy {
  limit: number;
  windowSec: number;
}

export default registerAs('rateLimit', () => {
  const env = process.env;
  const policies: Record<RateLimitPolicyName, RateLimitPolicy> = {
    'login:ip': {
      limit: parsePositiveInt(env.RATE_LIMIT_LOGIN_IP_PER_MIN, 10),
      windowSec: 60,
    },
    'login:fail': {
      limit: parsePositiveInt(env.RATE_LIMIT_LOGIN_FAIL_MAX, 5),
      windowSec: parsePositiveInt(env.RATE_LIMIT_LOGIN_FAIL_WINDOW_SEC, 900),
    },
    refresh: {
      limit: parsePositiveInt(env.RATE_LIMIT_REFRESH_PER_MIN, 10),
      windowSec: 60,
    },
    'api:user': {
      limit: parsePositiveInt(env.RATE_LIMIT_API_USER_PER_MIN, 120),
      windowSec: 60,
    },
    'api:anon': {
      limit: parsePositiveInt(env.RATE_LIMIT_API_ANON_PER_MIN, 60),
      windowSec: 60,
    },
    webhook: {
      limit: parsePositiveInt(env.RATE_LIMIT_WEBHOOK_PER_MIN, 30),
      windowSec: 60,
    },
    // Mỗi lần preview là một lượt gọi Google Sheets API (có hạn mức)
    'sheet:preview': {
      limit: parsePositiveInt(env.RATE_LIMIT_SHEET_PREVIEW_PER_MIN, 10),
      windowSec: 60,
    },
  };

  return {
    enabled: (env.RATE_LIMIT_ENABLED ?? 'true').toLowerCase() !== 'false',
    policies,
  };
});
