#!/usr/bin/env node
/**
 * Kiểm tra kết nối MQTT (EMQX) trước khi code luồng điểm danh.
 *
 * Chạy từ thư mục gốc repo:  node scripts/check-mqtt.mjs     (hoặc pnpm check:mqtt)
 *
 * Kiểm tra đúng những gì luồng điểm danh cần (docs/tour-attendance-project-structure.md mục 4.2):
 *   1. API kết nối broker qua TCP (MQTT_URL), MQTT 5
 *   2. Gửi / nhận QoS 1 – Event điểm danh gửi QoS 1
 *   3. Mobile / Admin Web kết nối qua WebSocket (MQTT_WS_URL), gửi được tới API (TCP)
 *   4. Shared subscription `$share/api/...` – nhiều bản API, mỗi lệnh chỉ một bản nhận
 *
 * Chỉ dùng topic tạm `tour/_check-<ngẫu nhiên>/...`, không đụng dữ liệu thật. Không in mật khẩu.
 */
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(root, 'apps/api/package.json'));
const mqtt = require('mqtt');

// --- Đọc .env (biến môi trường có sẵn được ưu tiên) ---
const env = {};
const envFile = path.join(root, '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([\w.-]+)\s*=\s*(.*)\s*$/.exec(line);
    if (!m || line.trim().startsWith('#')) continue;
    env[m[1]] = m[2].trim().replace(/^(['"])(.*)\1$/, '$2');
  }
}
const get = (key, fallback = '') => process.env[key] ?? env[key] ?? fallback;
const tcpUrl = get('MQTT_URL', 'mqtt://localhost:1883');
const wsUrl = get('MQTT_WS_URL', 'ws://localhost:8083/mqtt');
const username = get('MQTT_USERNAME') || undefined;
const password = get('MQTT_PASSWORD') || undefined;
const TIMEOUT = 5000;

const run = randomUUID().slice(0, 8);
const base = `tour/_check-${run}/round/r1`;
const results = [];
const clients = [];

const ok = (name, detail = '') => {
  results.push(true);
  console.log(`  ✅ ${name}${detail ? ` – ${detail}` : ''}`);
};
const fail = (name, err, hint) => {
  results.push(false);
  console.log(`  ❌ ${name} – ${err?.message ?? err}`);
  if (hint) console.log(`     → ${hint}`);
};

function hintFor(err, url) {
  const msg = String(err?.message ?? err);
  if (/ECONNREFUSED/.test(msg))
    return `Không có broker ở ${url}. Bật hạ tầng: pnpm dev:infra (cần Docker đang chạy), rồi chạy lại.`;
  if (/ENOTFOUND|EAI_AGAIN/.test(msg)) return 'Sai tên máy trong URL – kiểm tra .env.';
  if (/not authori[sz]ed|bad user ?name|password/i.test(msg))
    return 'Broker từ chối đăng nhập – kiểm tra MQTT_USERNAME / MQTT_PASSWORD hoặc xác thực trong EMQX Dashboard (http://localhost:18083).';
  if (/timeout/i.test(msg))
    return url.startsWith('ws')
      ? 'Không phản hồi qua WebSocket – kiểm tra cổng 8083 và đường dẫn /mqtt.'
      : 'Không phản hồi – kiểm tra cổng 1883 hoặc tường lửa.';
  return undefined;
}

function connect(url, label) {
  return new Promise((resolve, reject) => {
    const client = mqtt.connect(url, {
      protocolVersion: 5,
      clientId: `check-${label}-${run}`,
      username,
      password,
      connectTimeout: TIMEOUT,
      reconnectPeriod: 0,
      clean: true,
    });
    clients.push(client);
    const timer = setTimeout(
      () => reject(new Error(`timeout sau ${TIMEOUT / 1000}s`)),
      TIMEOUT + 500,
    );
    client.once('connect', connack => {
      clearTimeout(timer);
      resolve({ client, connack });
    });
    client.once('error', err => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

const subscribe = (client, topic) =>
  new Promise((resolve, reject) =>
    client.subscribe(topic, { qos: 1 }, (err, granted) => {
      if (err) return reject(err);
      const code = granted?.[0]?.qos;
      if (code === undefined || code > 2)
        return reject(new Error(`broker từ chối subscribe (mã ${code})`));
      resolve(code);
    }),
  );

const publish = (client, topic, payload) =>
  new Promise((resolve, reject) =>
    client.publish(topic, payload, { qos: 1 }, err => (err ? reject(err) : resolve())),
  );

function waitFor(client, topic, predicate, ms = TIMEOUT) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      client.removeListener('message', onMessage);
      reject(new Error(`không nhận được tin sau ${ms / 1000}s`));
    }, ms);
    function onMessage(t, payload) {
      if (t !== topic || !predicate(payload.toString())) return;
      clearTimeout(timer);
      client.removeListener('message', onMessage);
      resolve(payload.toString());
    }
    client.on('message', onMessage);
  });
}

const mask = u => u.replace(/\/\/([^:@/]+):[^@/]+@/, '//$1:***@');

console.log('MQTT TCP      :', mask(tcpUrl));
console.log('MQTT WebSocket:', mask(wsUrl));
console.log(
  'Tài khoản     :',
  username
    ? `${username} (có mật khẩu: ${password ? 'có' : 'không'})`
    : '(không – broker cho phép ẩn danh)',
);
console.log();

let api;
// 1. TCP
try {
  const { client, connack } = await connect(tcpUrl, 'api');
  api = client;
  const sessionInfo =
    connack?.properties?.sharedSubscriptionAvailable === false
      ? ', broker TẮT shared subscription'
      : '';
  ok('API kết nối TCP (MQTT 5)', `OK${sessionInfo}`);
} catch (err) {
  fail('API kết nối TCP (MQTT 5)', err, hintFor(err, tcpUrl));
}

// 2. QoS 1 round-trip trên TCP
if (api) {
  try {
    const topic = `${base}/events`;
    await subscribe(api, topic);
    const body = JSON.stringify({ check: run, at: Date.now() });
    const started = Date.now();
    const got = waitFor(api, topic, p => p === body);
    await publish(api, topic, body);
    await got;
    ok('Gửi / nhận QoS 1', `${Date.now() - started} ms`);
  } catch (err) {
    fail('Gửi / nhận QoS 1', err, 'Có thể do ACL của broker chặn topic tour/#.');
  }
}

// 3. WebSocket (Mobile / Admin Web) → API
let ws;
try {
  ({ client: ws } = await connect(wsUrl, 'mobile'));
  ok('Mobile / Web kết nối WebSocket');
} catch (err) {
  fail('Mobile / Web kết nối WebSocket', err, hintFor(err, wsUrl));
}
if (ws && api) {
  try {
    const topic = `${base}/commands`;
    await subscribe(api, topic);
    const body = JSON.stringify({ eventId: randomUUID(), check: run });
    const started = Date.now();
    const got = waitFor(api, topic, p => p === body);
    await publish(ws, topic, body);
    await got;
    ok('Lệnh từ WebSocket tới API (TCP)', `${Date.now() - started} ms`);
    await new Promise(r => api.unsubscribe(topic, r));
  } catch (err) {
    fail('Lệnh từ WebSocket tới API (TCP)', err);
  }
}

// 4. Shared subscription: 2 bản API, 6 lệnh → mỗi lệnh đúng 1 bản nhận
if (api) {
  try {
    const { client: api2 } = await connect(tcpUrl, 'api2');
    const shared = `$share/api/${base}/commands`;
    const topic = `${base}/commands`;
    await subscribe(api, shared);
    await subscribe(api2, shared);
    const seen = new Map();
    const count = who => (t, payload) => {
      if (t !== topic) return;
      const id = payload.toString();
      if (!id.startsWith('cmd-')) return;
      seen.set(id, [...(seen.get(id) ?? []), who]);
    };
    api.on('message', count('api1'));
    api2.on('message', count('api2'));
    const sender = ws ?? api;
    for (let i = 0; i < 6; i += 1) await publish(sender, topic, `cmd-${i}`);
    await new Promise(r => setTimeout(r, 1500));
    const dup = [...seen.values()].filter(w => w.length > 1).length;
    const per = { api1: 0, api2: 0 };
    for (const w of seen.values()) for (const x of w) per[x] += 1;
    if (seen.size !== 6) throw new Error(`chỉ nhận ${seen.size}/6 lệnh`);
    if (dup > 0)
      throw new Error(`${dup} lệnh bị cả hai bản API nhận – shared subscription không hoạt động`);
    ok(
      'Shared subscription $share/api/…',
      `6 lệnh, mỗi lệnh 1 bản nhận (api1: ${per.api1}, api2: ${per.api2})`,
    );
  } catch (err) {
    fail('Shared subscription $share/api/…', err, 'Cần broker hỗ trợ MQTT 5 (EMQX 5 có sẵn).');
  }
}

for (const c of clients) c.end(true);
const passed = results.filter(Boolean).length;
console.log();
if (passed === results.length) {
  console.log(
    `MQTT sẵn sàng (${passed}/${results.length}). EMQX Dashboard: http://localhost:18083 (admin / mật khẩu trong infra/docker-compose.yml).`,
  );
} else {
  console.log(`Có ${results.length - passed} mục lỗi (${passed}/${results.length} đạt).`);
  process.exitCode = 1;
}
