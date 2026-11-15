import { SetMetadata } from '@nestjs/common';
import type { RateLimitPolicyName } from '../../config/rate-limit.config.js';

export const RATE_LIMIT_POLICY_KEY = 'rateLimitPolicy';
export const SKIP_RATE_LIMIT_KEY = 'skipRateLimit';

/** Gắn policy rate limit cho route hoặc controller */
export const RateLimit = (policy: RateLimitPolicyName) =>
  SetMetadata(RATE_LIMIT_POLICY_KEY, policy);

/** Bỏ qua rate limit (ví dụ health check của Nginx) */
export const SkipRateLimit = () => SetMetadata(SKIP_RATE_LIMIT_KEY, true);
