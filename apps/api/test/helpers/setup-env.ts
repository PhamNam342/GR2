/**
 * Biến môi trường cho integration test. Đặt trước khi import AppModule/config.
 * Có thể ghi đè từ dòng lệnh, ví dụ: REDIS_URL_TEST=redis://:matkhau@localhost:6379/15
 */
process.env.NODE_ENV = 'test';
process.env.REDIS_URL =
  process.env.REDIS_URL_TEST || 'redis://localhost:6379/15';
process.env.Redis_URL = process.env.REDIS_URL;

process.env.JWT_ACCESS_SECRET = 'test_access_secret';
process.env.JWT_REFRESH_SECRET = 'test_refresh_secret';
process.env.JWT_ACCESS_TTL = '15m';
process.env.JWT_REFRESH_TTL_GUIDE = '7d';
process.env.JWT_REFRESH_TTL_ADMIN = '12h';

// Rút ngắn để test chạy nhanh
process.env.REFRESH_GRACE_SEC = '1';
process.env.REAUTH_TTL_SEC = '1';

process.env.RATE_LIMIT_ENABLED = 'true';
process.env.RATE_LIMIT_LOGIN_IP_PER_MIN = '10';
process.env.RATE_LIMIT_LOGIN_FAIL_MAX = '5';

// Google service account giả (test thay fetch, không gọi Google thật)
process.env.GOOGLE_SA_EMAIL = 'tour-sheet-reader@test.iam.gserviceaccount.com';

// MQTT broker thật cho test điểm danh (rounds.int-spec.ts); lịch tự mở Round chạy tay trong test
process.env.MQTT_URL = process.env.MQTT_URL_TEST || 'mqtt://localhost:1883';
process.env.ROUND_SCHEDULER_ENABLED = 'false';
