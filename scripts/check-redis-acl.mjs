#!/usr/bin/env node
/**
 * Kiểm tra quyền (ACL) của tài khoản Redis trong .env.
 * Dùng khi gặp lỗi "NOPERM No permissions to access a key".
 *
 * Chạy từ thư mục gốc repo:  node scripts/check-redis-acl.mjs
 * Không in mật khẩu. Chỉ ghi các khóa thử có TTL 10 giây rồi xóa ngay.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(root, 'apps/api/package.json'));
const { Redis } = require('ioredis');

// --- Đọc .env giống cách API đọc (ưu tiên Redis_* rồi tới REDIS_*) ---
const env = {};
for (const line of fs.readFileSync(path.join(root, '.env'), 'utf8').split(/\r?\n/)) {
  const m = /^\s*([\w.-]+)\s*=\s*(.*)\s*$/.exec(line);
  if (!m || line.trim().startsWith('#')) continue;
  env[m[1]] = m[2].trim().replace(/^(['"])(.*)\1$/, '$2');
}
const pick = (...keys) => keys.map((k) => env[k]).find((v) => v) || '';
const url = pick('Redis_URL', 'REDIS_URL');
const prefix = pick('Redis_Key_Prefix', 'REDIS_KEY_PREFIX');
const safeUrl = url.replace(/:[^:@/]+@/, ':***@');

console.log('Kết nối :', safeUrl || '(host/port riêng)');
console.log('Tiền tố :', prefix ? `"${prefix}"` : '(không đặt)');
console.log('');

const client = url
  ? new Redis(url, { maxRetriesPerRequest: 1, lazyConnect: true })
  : new Redis({
      host: pick('Redis_IP', 'REDIS_HOST', 'REDIS_IP') || 'localhost',
      port: Number(pick('Redis_Port', 'REDIS_PORT') || 6379),
      username: pick('Redis_Username', 'REDIS_USERNAME') || undefined,
      password: pick('Redis_Password', 'REDIS_PASSWORD') || undefined,
      maxRetriesPerRequest: 1,
      lazyConnect: true,
    });
client.on('error', () => {});

const run = async (label, fn) => {
  try {
    const out = await fn();
    console.log(`  OK    ${label}${out === undefined ? '' : `  → ${out}`}`);
    return true;
  } catch (err) {
    console.log(`  LỖI   ${label}  → ${err.message}`);
    return false;
  }
};

try {
  await client.connect();
} catch (err) {
  console.log('Không kết nối được Redis:', err.message);
  process.exit(1);
}

console.log('1) Tài khoản và quyền');
let user = '';
await run('ACL WHOAMI', async () => (user = await client.call('ACL', 'WHOAMI')));
await run('ACL GETUSER', async () => {
  const info = await client.call('ACL', 'GETUSER', user);
  const out = {};
  for (let i = 0; i < info.length; i += 2) {
    if (['keys', 'commands', 'selectors', 'flags'].includes(info[i])) out[info[i]] = info[i + 1];
  }
  return JSON.stringify(out);
});

console.log('\n2) Thử ghi khóa với các tiền tố (TTL 10 giây, xóa ngay sau đó)');
const candidates = [...new Set([prefix, '', `${user}:`, 'gr2:', 'tour:', `${user}_`].filter((p) => p !== undefined))];
const allowed = [];
for (const p of candidates) {
  const key = `${p}acl-check:${Date.now()}`;
  const ok = await run(`SET ${key}`, async () => {
    await client.set(key, '1', 'EX', 10);
    await client.del(key);
  });
  if (ok) allowed.push(p);
}

console.log('\n3) Các lệnh API cần (với tiền tố hiện tại)');
const k = (s) => `${prefix}${s}`;
await run('EVAL + TIME (rate limit)', () =>
  client.eval("redis.call('TIME'); return 1", 1, k('acl-check:eval')),
);
await run('ZADD + PEXPIRE (rate limit)', async () => {
  await client.zadd(k('acl-check:z'), Date.now(), 'a');
  await client.pexpire(k('acl-check:z'), 10000);
  await client.del(k('acl-check:z'));
});
await run('MULTI SET/SADD/EXPIRE (tạo phiên)', async () => {
  const res = await client
    .multi()
    .set(k('acl-check:s'), '1', 'EX', 10)
    .sadd(k('acl-check:set'), 'a')
    .expire(k('acl-check:set'), 10)
    .del(k('acl-check:s'), k('acl-check:set'))
    .exec();
  const failed = res.find(([e]) => e);
  if (failed) throw failed[0];
});
await run('MGET (JwtAuthGuard)', () => client.mget(k('acl-check:a'), k('acl-check:b')));

console.log('\nKết luận:');
if (allowed.length === 0) {
  console.log('  Không tiền tố nào ghi được. Hỏi người quản lý server Redis vùng khóa được cấp (dòng "keys" ở mục 1).');
} else if (allowed.includes(prefix)) {
  console.log(`  Tiền tố hiện tại "${prefix}" ghi được. Nếu ở mục 3 còn LỖI thì tài khoản bị chặn lệnh đó (xem dòng "commands").`);
} else {
  console.log(`  Tiền tố hiện tại ${prefix ? `"${prefix}"` : '(không đặt)'} KHÔNG ghi được.`);
  console.log(`  Ghi được với: ${allowed.map((p) => (p ? `"${p}"` : '(không tiền tố)')).join(', ')}`);
  console.log(`  → Sửa .env: Redis_Key_Prefix=${allowed[0]}`);
}
client.disconnect();
