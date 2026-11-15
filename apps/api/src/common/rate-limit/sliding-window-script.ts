/**
 * Cửa sổ trượt (sliding window log) – chạy nguyên tử trong Redis.
 * Giải thích chi tiết: README.md mục 3–4.
 *
 * KEYS[1] = rl:<policy>:<subject>
 * ARGV[1] = windowMs
 * ARGV[2] = limit
 * ARGV[3] = member (uuid duy nhất cho request)
 * ARGV[4] = '1' ghi nhận request | '0' chỉ kiểm tra (peek)
 *
 * Trả về {allowed (1|0), count, retryAfterMs}
 */
export const SLIDING_WINDOW_LUA = `
local t = redis.call('TIME')
local now = tonumber(t[1]) * 1000 + math.floor(tonumber(t[2]) / 1000)
local window = tonumber(ARGV[1])
local limit = tonumber(ARGV[2])

redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now - window)
local n = redis.call('ZCARD', KEYS[1])

if n >= limit then
  local oldest = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
  local retry = window
  if oldest[2] then retry = tonumber(oldest[2]) + window - now end
  if retry < 1 then retry = 1 end
  return {0, n, retry}
end

if ARGV[4] == '1' then
  redis.call('ZADD', KEYS[1], now, ARGV[3])
  redis.call('PEXPIRE', KEYS[1], window)
  n = n + 1
end
return {1, n, 0}
`;
