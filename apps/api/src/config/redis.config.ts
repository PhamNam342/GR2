import { registerAs } from '@nestjs/config';

export default registerAs('redis', () => {
  const host = (
    process.env.Redis_IP ||
    process.env.REDIS_HOST ||
    process.env.REDIS_IP ||
    'localhost'
  ).trim();

  const port = parseInt(
    (process.env.Redis_Port || process.env.REDIS_PORT || '6379').trim(),
    10,
  );

  const username = (
    process.env.Redis_Username ||
    process.env.REDIS_USERNAME ||
    ''
  ).trim();

  const password = (
    process.env.Redis_Password ||
    process.env.REDIS_PASSWORD ||
    ''
  ).trim();

  const url = (process.env.Redis_URL || process.env.REDIS_URL || '').trim();

  // Tiền tố cho MỌI khóa (ví dụ "nampq:"). Cần khi Redis dùng chung có ACL chỉ cho phép
  // một vùng khóa, nếu không sẽ gặp lỗi "NOPERM No permissions to access a key".
  const keyPrefix = (
    process.env.Redis_Key_Prefix ||
    process.env.REDIS_KEY_PREFIX ||
    ''
  ).trim();

  return {
    host,
    port,
    username: username || undefined,
    password: password || undefined,
    url: url || undefined,
    keyPrefix: keyPrefix || undefined,
    maxRetriesPerRequest: 3,
    retryDelayMaxMs: 3000,
  };
});
