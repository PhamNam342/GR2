export const RedisKeys = {
  // Hash: field = tripPassengerId, value = JSON {assignedBus, actualBus, status, version}
  roundState: (roundId: string) => `round:{${roundId}}:state`,

  // Redis Stream: lưu chuỗi Event đã duyệt để ghi lô vào PostgreSQL khi đóng Round
  roundEvents: (roundId: string) => `round:{${roundId}}:events`,

  // Counter: bộ đếm số thứ tự Event trong Round
  roundSeq: (roundId: string) => `round:{${roundId}}:seq`,

  // String + TTL: Khóa chống xử lý trùng lặp lệnh dựa trên eventId (SET NX EX)
  dedupe: (roundId: string, eventId: string) => `round:{${roundId}}:dedupe:${eventId}`,

  // Distributed Lock khi đóng Round (chỉ cho phép 1 bản API thực hiện đóng Round)
  lock: (roundId: string) => `round:{${roundId}}:lock`,

  // Hash: { tripId, status: OPENED | CLOSING } – Lua chỉ nhận lệnh khi status = OPENED
  meta: (roundId: string) => `round:{${roundId}}:meta`,

  // Set: trip_bus_id hợp lệ của Trip – kiểm tra lệnh đổi xe
  buses: (roundId: string) => `round:{${roundId}}:buses`,
};

/** Khóa Redis cho việc chạy định kỳ (chỉ một bản API chạy mỗi lượt) */
export const SchedulerKeys = {
  // String + TTL ≈ chu kỳ: lượt kiểm tra Round cần tự mở
  roundTick: () => 'scheduler:round-open',
};

/**
 * Khóa Redis cho xác thực (xem apps/api/src/modules/auth/README.md mục 3).
 * Hash tag {userId} giữ mọi khóa của một User cùng slot khi chạy Redis Cluster.
 * Mọi khóa đều phải có TTL vì Redis chạy với maxmemory-policy noeviction.
 */
export const AuthKeys = {
  // String + TTL (thời gian còn lại của access token): access token bị thu hồi
  accessBlacklist: (jti: string) => `auth:bl:access:${jti}`,

  // String + TTL refresh: jti của refresh token hiện hành trong phiên
  session: (userId: string, sid: string) => `auth:sess:{${userId}}:${sid}`,

  // String + TTL ân hạn: jti vừa bị thay
  sessionPrev: (userId: string, sid: string) => `auth:sess:{${userId}}:${sid}:prev`,

  // String + TTL ân hạn: JSON cặp token vừa cấp (trả lại khi client gửi trùng)
  sessionLast: (userId: string, sid: string) => `auth:sess:{${userId}}:${sid}:last`,

  // Set + TTL refresh: các sid đang hoạt động của User
  userSessions: (userId: string) => `auth:user:{${userId}}:sessions`,

  // String + TTL access: mốc thu hồi (ms); access token ký trước mốc này bị từ chối
  userRevokedAt: (userId: string) => `auth:user:{${userId}}:revoked_at`,

  // String + TTL ngắn: phiên vừa xác thực lại, được làm thao tác nhạy cảm
  reauth: (userId: string, sid: string) => `auth:reauth:{${userId}}:${sid}`,

  // Hash + TTL refresh: thiết bị của phiên (client, platform, createdAt, lastSeenAt)
  sessionMeta: (userId: string, sid: string) => `auth:sess:{${userId}}:${sid}:meta`,

  // String + TTL 1 giờ: token xác nhận "Quên mật khẩu" (khóa là SHA-256 của token) → userId
  passwordReset: (tokenHash: string) => `auth:pwreset:${tokenHash}`,
};

/**
 * Khóa Redis cho module trips (apps/api/src/modules/trips/README.md mục 4).
 */
export const TripKeys = {
  // String + TTL: kết quả của request "Tạo Trip" theo Idempotency-Key ("PENDING" hoặc tripId)
  createIdempotency: (userId: string, key: string) => `trip:create:{${userId}}:${key}`,
};

/**
 * Khóa Redis cho rate limit (xem apps/api/src/common/rate-limit/README.md).
 */
export const RateLimitKeys = {
  // Sorted Set + TTL cửa sổ: thời điểm (ms) của từng request trong cửa sổ trượt
  bucket: (policy: string, subject: string) => `rl:${policy}:${subject}`,
};
