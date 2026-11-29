/**
 * Script Lua chạy nguyên tử trong Redis (docs/tour-attendance-project-structure.md mục 4.5).
 * Mọi khóa của một Round cùng hash tag {roundId} → chạy được trên Redis Cluster.
 */

/**
 * Áp dụng một lệnh điểm danh.
 * KEYS: 1 state (Hash) · 2 events (Stream) · 3 seq · 4 dedupe:<eventId> · 5 meta (Hash)
 * ARGV: 1 tripPassengerId · 2 baseVersion · 3 patch JSON · 4 event JSON · 5 TTL (giây) cho khóa chống trùng và Stream
 *
 * Trả về:
 *   {'APPLIED',   seq, stateJson}    – đã áp dụng, stateJson là trạng thái mới
 *   {'CONFLICT',  seq, stateJson}    – baseVersion cũ, stateJson là trạng thái hiện tại
 *   {'DUPLICATE', storedJson}        – eventId đã xử lý; storedJson = {result, seq, state} lần đầu
 *   {'REJECTED',  reason}            – ROUND_NOT_OPEN | NOT_IN_ROUND | ASSIGNED_BUS_REQUIRED
 *
 * Lưu ý cjson: null trong JSON thành cjson.null (không phải nil) nên vẫn được encode lại là null;
 * so sánh "không có giá trị" phải xét cả nil lẫn cjson.null.
 */
export const APPLY_ATTENDANCE_LUA = `
if redis.call('HGET', KEYS[5], 'status') ~= 'OPENED' then
  return {'REJECTED', 'ROUND_NOT_OPEN'}
end
local prev = redis.call('GET', KEYS[4])
if prev then
  return {'DUPLICATE', prev}
end
local raw = redis.call('HGET', KEYS[1], ARGV[1])
if not raw then
  return {'REJECTED', 'NOT_IN_ROUND'}
end
local ttl = tonumber(ARGV[5])
local st = cjson.decode(raw)
if tonumber(st.version) ~= tonumber(ARGV[2]) then
  local seq = redis.call('INCR', KEYS[3])
  redis.call('XADD', KEYS[2], '*', 'seq', seq, 'result', 'CONFLICT', 'applied', '', 'event', ARGV[4])
  redis.call('EXPIRE', KEYS[2], ttl)
  redis.call('SET', KEYS[4], '{"result":"CONFLICT","seq":' .. seq .. ',"state":' .. raw .. '}', 'EX', ttl)
  return {'CONFLICT', tostring(seq), raw}
end
local patch = cjson.decode(ARGV[3])
for k, v in pairs(patch) do st[k] = v end
local assigned = st.assignedTripBusId
if st.status ~= 'EXCUSED' and (assigned == nil or assigned == cjson.null) then
  return {'REJECTED', 'ASSIGNED_BUS_REQUIRED'}
end
st.version = tonumber(st.version) + 1
local out = cjson.encode(st)
local seq = redis.call('INCR', KEYS[3])
redis.call('HSET', KEYS[1], ARGV[1], out)
redis.call('XADD', KEYS[2], '*', 'seq', seq, 'result', 'APPLIED', 'applied', st.version, 'event', ARGV[4])
redis.call('EXPIRE', KEYS[2], ttl)
redis.call('SET', KEYS[4], '{"result":"APPLIED","seq":' .. seq .. ',"state":' .. out .. '}', 'EX', ttl)
return {'APPLIED', tostring(seq), out}
`;

/**
 * Bắt đầu đóng Round: chặn lệnh mới (status → CLOSING).
 * KEYS: 1 meta. Trả về trạng thái trước đó: 'OPENED' | 'CLOSING' | false (không có state).
 */
export const BEGIN_CLOSE_LUA = `
local s = redis.call('HGET', KEYS[1], 'status')
if s == 'OPENED' or s == 'CLOSING' then
  redis.call('HSET', KEYS[1], 'status', 'CLOSING')
end
return s
`;

/** Giải phóng khóa chỉ khi đúng chủ (token) – tránh xóa khóa của bản API khác. KEYS: 1 lock. ARGV: 1 token */
export const RELEASE_LOCK_LUA = `
if redis.call('GET', KEYS[1]) == ARGV[1] then
  return redis.call('DEL', KEYS[1])
end
return 0
`;
