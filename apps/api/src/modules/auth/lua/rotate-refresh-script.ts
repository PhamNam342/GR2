/**
 * Xoay vòng refresh token – chạy nguyên tử trong Redis. Giải thích: README.md mục 5.
 *
 * KEYS[1] = auth:sess:{uid}:sid         jti hiện hành
 * KEYS[2] = auth:sess:{uid}:sid:prev    jti vừa bị thay (TTL ân hạn)
 * KEYS[3] = auth:sess:{uid}:sid:last    JSON cặp token vừa cấp (TTL ân hạn)
 * KEYS[4] = auth:user:{uid}:sessions    Set các sid
 * ARGV[1] = oldJti   ARGV[2] = newJti   ARGV[3] = refreshTtlSec
 * ARGV[4] = sid      ARGV[5] = graceSec ARGV[6] = newTokensJson
 *
 * Trả về {'OK'} | {'GRACE', lastTokensJson} | {'REUSE_DETECTED'} | {'SESSION_REVOKED'}
 */
export const ROTATE_REFRESH_LUA = `
local cur = redis.call('GET', KEYS[1])
if not cur then
  return {'SESSION_REVOKED'}
end

if cur ~= ARGV[1] then
  if redis.call('GET', KEYS[2]) == ARGV[1] then
    local last = redis.call('GET', KEYS[3])
    if last then return {'GRACE', last} end
  end
  redis.call('DEL', KEYS[1], KEYS[2], KEYS[3])
  redis.call('SREM', KEYS[4], ARGV[4])
  return {'REUSE_DETECTED'}
end

local grace = tonumber(ARGV[5])
redis.call('SET', KEYS[2], ARGV[1], 'EX', grace)
redis.call('SET', KEYS[3], ARGV[6], 'EX', grace)
redis.call('SET', KEYS[1], ARGV[2], 'EX', tonumber(ARGV[3]))
redis.call('EXPIRE', KEYS[4], tonumber(ARGV[3]))
return {'OK'}
`;
