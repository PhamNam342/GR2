# `common/rate-limit` – Giới hạn tốc độ request bằng Redis

Tài liệu này giải thích cơ chế **rate limit** dùng chung cho mọi module của API. Phần REST API **đã cài đặt và có test** – xem mục 12 (Trạng thái) và mục 13 (Chạy test). Phần MQTT (mục 8) làm ở GĐ4.

Liên quan: `docs/tour-attendance-project-structure.md` mục 4.4 (khóa Redis), mục 5 (cân bằng tải); `modules/auth/README.md` (chống dò mật khẩu).

---

## 1. Mục đích

| Rủi ro                    | Ví dụ trong dự án                                  | Rate limit giúp gì                    |
| ------------------------- | -------------------------------------------------- | ------------------------------------- |
| Dò mật khẩu (brute force) | Thử hàng nghìn mật khẩu cho tài khoản Admin        | Chặn sau vài lần sai                  |
| Client lỗi gửi lặp vô hạn | App bị bug, gọi `/rounds/:id/snapshot` liên tục    | Một client không làm chậm cả hệ thống |
| Lạm dụng webhook          | Apps Script `onEdit` bắn quá nhiều khi dán cả bảng | Bảo vệ hàng đợi đồng bộ               |

Rate limit **không** thay thế xác thực hay kiểm tra quyền; nó chỉ hạn chế số lần gọi.

---

## 2. Vì sao phải đặt bộ đếm trong Redis

Theo mục 5 của tài liệu cấu trúc, API chạy 2 bản sau Nginx (`least_conn`). Nếu mỗi bản tự đếm trong bộ nhớ (ví dụ `@nestjs/throttler` với storage mặc định):

```text
Giới hạn 10 lần/phút
Nginx chia đều → bản A đếm 10, bản B đếm 10 → thực tế cho qua 20 lần/phút
```

Đặt bộ đếm trong Redis thì mọi bản đọc chung một con số, giới hạn đúng bất kể chạy bao nhiêu bản. Cách này cũng giữ đúng quy tắc "API stateless" ở mục 5.2.

---

## 3. Chọn thuật toán

| Thuật toán                            | Cách làm                              | Ưu                                            | Nhược                                                                            |
| ------------------------------------- | ------------------------------------- | --------------------------------------------- | -------------------------------------------------------------------------------- |
| Cửa sổ cố định (fixed window)         | `INCR` + `EXPIRE` theo từng phút      | Đơn giản, 1 khóa nhỏ                          | Lách được ở ranh giới: 10 lần lúc 00:59 + 10 lần lúc 01:00 = 20 lần trong 2 giây |
| **Cửa sổ trượt (sliding window log)** | Sorted Set lưu thời điểm từng request | Chính xác, không có lỗ ranh giới              | Tốn bộ nhớ tỉ lệ với giới hạn                                                    |
| Token bucket                          | Lưu số "xu" còn lại + thời điểm nạp   | Cho phép dồn (burst) có kiểm soát, 1 khóa nhỏ | Khó giải thích hơn                                                               |

**Chọn cửa sổ trượt** cho REST API: giới hạn ở đây nhỏ (tối đa vài trăm/phút) nên bộ nhớ không đáng kể, và dễ trình bày, dễ kiểm thử.

### Cách cửa sổ trượt hoạt động

Mỗi chủ thể (IP, User…) có một Sorted Set. Mỗi request thêm một phần tử với **score = thời điểm (ms)**.

```text
Giới hạn 3 lần / 60 s.  Lúc t = 100 s có request mới:

Set trước:  [ 30s, 55s, 70s, 95s ]
Bước 1 – xóa phần tử cũ hơn t - 60 = 40s   → [ 55s, 70s, 95s ]
Bước 2 – đếm: 3 ≥ 3                        → TỪ CHỐI
Retry-After = (55 + 60) - 100 = 15 s        (khi phần tử cũ nhất rơi khỏi cửa sổ)
```

---

## 4. Script Lua (`sliding-window-script.ts`)

Bốn bước xóa – đếm – thêm – đặt TTL phải **nguyên tử**. Nếu tách thành nhiều lệnh, hai bản API có thể cùng đếm thấy 9 (dưới giới hạn 10) và cùng thêm → 11.

```lua
-- KEYS[1] = rl:<policy>:<subject>
-- ARGV[1] = windowMs  ARGV[2] = limit  ARGV[3] = member (uuid duy nhất cho request)
-- Trả về: {allowed(1|0), countAfter, retryAfterMs}
local t = redis.call('TIME')                       -- giờ của Redis, không dùng giờ máy API
local now = t[1] * 1000 + math.floor(t[2] / 1000)
local window = tonumber(ARGV[1])
local limit = tonumber(ARGV[2])

redis.call('ZREMRANGEBYSCORE', KEYS[1], 0, now - window)
local n = redis.call('ZCARD', KEYS[1])

if n >= limit then
  local oldest = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
  return {0, n, tonumber(oldest[2]) + window - now}
end

redis.call('ZADD', KEYS[1], now, ARGV[3])
redis.call('PEXPIRE', KEYS[1], window)
return {1, n + 1, 0}
```

Ghi chú:

- **Lấy giờ bằng `TIME` của Redis**: hai bản API có thể lệch đồng hồ vài trăm ms; dùng một nguồn giờ chung thì thứ tự luôn đúng.
- **`member` phải duy nhất** (`randomUUID()`): hai request trùng mili-giây mà dùng `now` làm member thì `ZADD` ghi đè, đếm thiếu.
- **`PEXPIRE` bắt buộc**: Redis đặt `maxmemory-policy noeviction`; khóa không TTL sẽ tích dần và có thể làm Redis từ chối ghi State của Round.
- Request bị từ chối **không** được thêm vào Set, nên người dùng không bị "phạt" kéo dài.

---

## 5. Chính sách (policy)

| Policy       | Chủ thể (subject)         | Giới hạn                | Áp cho                              |
| ------------ | ------------------------- | ----------------------- | ----------------------------------- |
| `login:ip`   | IP                        | 10 / 60 s               | `POST /auth/login`                  |
| `login:fail` | email (chữ thường)        | 5 lần **sai** / 15 phút | `POST /auth/login`                  |
| `refresh`    | `sid` trong refresh token | 10 / 60 s               | `POST /auth/refresh`                |
| `api:user`   | `userId`                  | 120 / 60 s              | Mặc định cho request đã đăng nhập   |
| `api:anon`   | IP                        | 60 / 60 s               | Mặc định cho request chưa đăng nhập |
| `webhook`    | `tripId`                  | 30 / 60 s               | `POST /sheets/webhook`              |

Khóa Redis: `rl:<policy>:<subject>`, ví dụ `rl:login:ip:203.0.113.5`, `rl:api:user:7f3c…`.

### Hai lớp cho đăng nhập

- `login:ip` chặn **một máy** thử nhiều tài khoản.
- `login:fail` chặn **nhiều máy** cùng thử một tài khoản. Chỉ ghi nhận khi đăng nhập **sai**, nên Guide gõ đúng không bị ảnh hưởng. Đăng nhập đúng thì `DEL` khóa này.

Không trả thông báo khác nhau giữa "sai mật khẩu" và "bị khóa tạm" theo kiểu lộ thông tin tài khoản có tồn tại hay không; cùng dùng `429` kèm `Retry-After`.

---

## 6. Cách dùng trong NestJS

```ts
// Gắn policy cho từng route
@RateLimit('login:ip')
@Post('login')
login(@Body() dto: LoginDto) { ... }

// Không gắn gì → RateLimitGuard tự dùng api:user hoặc api:anon
@Get('trips')
findAll() { ... }

// Bỏ qua (health check của Nginx)
@SkipRateLimit()
@Get('health/ready')
ready() { ... }
```

`RateLimitGuard` đăng ký **toàn cục** (`APP_GUARD` trong `RateLimitModule`). Guard toàn cục chạy **trước** `JwtAuthGuard` của từng route, nên nó tự kiểm tra chữ ký access token (chỉ HMAC, không gọi Redis) để lấy `userId`:

- Token hợp lệ → `api:user`, đếm theo `userId`.
- Không có token hoặc token sai chữ ký → `api:anon`, đếm theo IP.

**Không** đọc `userId` từ token chưa kiểm tra chữ ký: kẻ xấu có thể tự tạo token mang `userId` của Guide khác và gửi liên tục để làm cạn hạn mức của Guide đó.

Với policy `login:fail`, guard không dùng; `AuthService` gọi trực tiếp `RateLimitService.peek()` trước khi so mật khẩu, `consume()` khi sai và `reset()` khi đúng. `RateLimitService` là provider toàn cục nên module nào cũng inject được.

Phản hồi:

```http
HTTP/1.1 429 Too Many Requests
Retry-After: 15
X-RateLimit-Limit: 10
X-RateLimit-Remaining: 0

{ "statusCode": 429, "message": "Quá nhiều yêu cầu, thử lại sau 15 giây" }
```

Request được cho qua cũng nên trả `X-RateLimit-Limit` và `X-RateLimit-Remaining` để client (Admin Web, Mobile) chủ động giãn nhịp.

---

## 7. Lấy đúng IP khi đứng sau Nginx

Không cấu hình thì mọi request đều có IP của container Nginx → **toàn hệ thống dùng chung một bộ đếm `api:anon`**, một người bị chặn là tất cả bị chặn.

`apps/api/src/main.ts`:

```ts
const app = await NestFactory.create<NestExpressApplication>(AppModule);
app.set(
  'trust proxy',
  process.env.TRUST_PROXY || 'loopback, linklocal, uniquelocal',
);
```

Mặc định chỉ tin proxy có IP nội bộ (loopback, `10.x`, `172.16–31.x`, `192.168.x`) – đúng với Nginx chạy trong mạng Docker. Client từ Internet gọi thẳng API thì header `X-Forwarded-For` của họ bị bỏ qua. Có thể đổi bằng biến `TRUST_PROXY` (ví dụ `1` = tin đúng một lớp proxy).

`infra/nginx/nginx.conf`, trong `location /api/` (đã có sẵn):

```nginx
proxy_set_header X-Real-IP $remote_addr;
proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
```

Chỉ đặt `trust proxy` khi API thực sự nằm sau Nginx; nếu client gọi thẳng API mà vẫn tin header, kẻ tấn công tự đặt `X-Forwarded-For` để đổi IP và lách giới hạn.

---

## 8. Lệnh điểm danh qua MQTT – xử lý khác

Lệnh điểm danh **không đi qua REST** mà qua topic `tour/{tripId}/round/{roundId}/commands`, nên `RateLimitGuard` không áp dụng. Quan trọng hơn: **không được từ chối lệnh điểm danh chỉ vì quá giới hạn.**

Lý do: Guide mất sóng trên xe, các lệnh nằm trong outbox SQLite. Khi có sóng lại, app gửi dồn vài chục đến vài trăm lệnh trong vài giây. Nếu trả `REJECTED` vì quá giới hạn, dữ liệu điểm danh bị mất.

Thay vào đó:

| Lớp                | Biện pháp                                                                                                                                                     |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Mobile             | Gửi outbox theo nhịp (ví dụ ~10 lệnh/giây), chờ phản hồi trên topic `events` rồi mới gửi tiếp                                                                 |
| EMQX               | Bật giới hạn tốc độ tin nhắn trên listener WebSocket; EMQX làm chậm việc đọc từ client thay vì bỏ tin (kiểm tra lại trong tài liệu EMQX 5 khi cấu hình ở GĐ4) |
| API (`attendance`) | Chỉ **đếm và ghi log cảnh báo** khi một Guide vượt ngưỡng bất thường, không chặn                                                                              |

Việc gọi ra Apps Script (đẩy thay đổi sang Sheet) là chiều **đi ra** và đã có giới hạn riêng bằng limiter của hàng đợi BullMQ theo Trip (mục 5.2 bước 5), không dùng module này.

---

## 9. Khi Redis lỗi

Chọn **fail-open** cho rate limit: nếu không gọi được Redis thì cho request đi qua và ghi log `warn`. Rate limit là lớp bảo vệ phụ; chặn toàn bộ người dùng vì Redis chập chờn gây hại nhiều hơn. Trường hợp Redis chết hẳn thì `/health/ready` báo lỗi và Nginx ngừng gửi request tới bản API đó.

Ngoại lệ: `login:fail` có thể chọn fail-closed nếu muốn chặt hơn với Admin.

Vì fail-open nên lỗi cấu hình Redis chỉ hiện thành **cảnh báo** trong log, ví dụ `Rate limit login:ip bị bỏ qua do lỗi Redis: NOPERM No permissions to access a key`. Gặp cảnh báo này nghĩa là rate limit **đang không hoạt động**. `NOPERM` do ACL của Redis dùng chung giới hạn vùng khóa: đặt `Redis_Key_Prefix` đúng vùng được cấp (xem `modules/auth/README.md` mục 8).

---

## 10. Cấu trúc file

```text
common/rate-limit/
├─ README.md                  # tài liệu này
├─ rate-limit.module.ts       # @Global: đăng ký APP_GUARD, APP_FILTER, export RateLimitService
├─ rate-limit.service.ts      # consume / peek / reset, nạp script bằng defineCommand, fail-open
├─ rate-limit.guard.ts        # chọn policy, xác định subject, đặt header, ném 429
├─ rate-limit.guard.spec.ts   # unit test của guard
├─ rate-limit.decorator.ts    # @RateLimit(policy), @SkipRateLimit()
├─ rate-limit.exception.ts    # RateLimitExceededException + filter đặt Retry-After
└─ sliding-window-script.ts   # script Lua mục 4 (export chuỗi, không cần copy asset khi build)
config/rate-limit.config.ts   # bảng policy mục 5, đọc từ biến môi trường
packages/shared/src/redis-keys.ts   # + RateLimitKeys.bucket(policy, subject)
```

Đã gắn:

| Route                           | Decorator                                                                                       |
| ------------------------------- | ----------------------------------------------------------------------------------------------- |
| `POST /api/auth/login`          | `@RateLimit('login:ip')` (+ `login:fail` trong `AuthService`)                                   |
| `POST /api/auth/refresh`        | `@RateLimit('refresh')`                                                                         |
| `POST /api/auth/reauth`         | mặc định `api:user` (+ `login:fail` trong `AuthService`)                                        |
| `HealthController`              | `@SkipRateLimit()`                                                                              |
| `POST /api/trips/sheet-preview` | `@RateLimit('sheet:preview')` – 10 lần/phút/Admin, vì mỗi lần là một lượt gọi Google Sheets API |
| Mọi route khác                  | mặc định `api:user` / `api:anon`                                                                |

`POST /sheets/webhook` chưa có; khi tạo thì gắn `@RateLimit('webhook')` (guard đếm theo `body.tripId`).

### Biến môi trường

| Biến                               | Mặc định                           | Ghi chú                                                      |
| ---------------------------------- | ---------------------------------- | ------------------------------------------------------------ |
| `RATE_LIMIT_ENABLED`               | `true`                             | Đặt `false` khi chạy `scripts/simulate-clients.ts` để đo tải |
| `RATE_LIMIT_LOGIN_IP_PER_MIN`      | `10`                               |                                                              |
| `RATE_LIMIT_LOGIN_FAIL_MAX`        | `5`                                |                                                              |
| `RATE_LIMIT_LOGIN_FAIL_WINDOW_SEC` | `900`                              | 15 phút                                                      |
| `RATE_LIMIT_REFRESH_PER_MIN`       | `10`                               |                                                              |
| `RATE_LIMIT_API_USER_PER_MIN`      | `120`                              |                                                              |
| `RATE_LIMIT_API_ANON_PER_MIN`      | `60`                               |                                                              |
| `RATE_LIMIT_WEBHOOK_PER_MIN`       | `30`                               |                                                              |
| `RATE_LIMIT_SHEET_PREVIEW_PER_MIN` | `10`                               |                                                              |
| `TRUST_PROXY`                      | `loopback, linklocal, uniquelocal` | Xem mục 7                                                    |

---

## 11. Kiểm thử (T080, T086)

| #   | Kịch bản                                                                                                                                | File test                     |
| --- | --------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| 1   | `login` lần 11 trong một phút từ một IP → 429, `Retry-After` > 0, `X-RateLimit-Remaining: 0`                                            | `test/auth.int-spec.ts`       |
| 2   | Hai bản API (hai kết nối Redis) nhận 20 request song song → đúng 5 request qua, không gấp đôi                                           | `test/rate-limit.int-spec.ts` |
| 3   | IP khác (`X-Forwarded-For` như sau Nginx) → bộ đếm riêng                                                                                | `test/auth.int-spec.ts`       |
| 4   | Sai mật khẩu 5 lần → lần 6 bị 429 dù mật khẩu đúng và đổi IP; đăng nhập đúng thì xóa bộ đếm                                             | `test/auth.int-spec.ts`       |
| 5   | Mọi khóa `rl:*` có TTL                                                                                                                  | `test/rate-limit.int-spec.ts` |
| 6   | Redis lỗi → cho qua (fail-open), ghi log cảnh báo                                                                                       | `test/rate-limit.int-spec.ts` |
| 7   | Cửa sổ trượt: request cũ rơi khỏi cửa sổ thì gọi tiếp được; request bị chặn không ghi thêm; `peek` không ghi                            | `test/rate-limit.int-spec.ts` |
| 8   | Token giả chữ ký không được tính vào `api:user` của người khác; `@SkipRateLimit` không gọi Redis; subject đúng cho `refresh`, `webhook` | `rate-limit.guard.spec.ts`    |
| 9   | Chạy thật 2 bản API sau Nginx (`docker-compose.scale.yml`)                                                                              | chưa có – làm ở T086          |

## 12. Trạng thái

- [x] Script cửa sổ trượt + test nguyên tử
- [x] `RateLimitService`, `RateLimitGuard`, decorator, policy, filter 429
- [x] `trust proxy` (header Nginx đã có sẵn)
- [x] Gắn `@RateLimit` cho `auth`; `@SkipRateLimit` cho `health`
- [ ] Gắn `@RateLimit('webhook')` khi có `POST /sheets/webhook`
- [ ] Ghi log cảnh báo lệnh MQTT bất thường (GĐ4)
- [ ] Kiểm thử cân bằng tải thật với 2 bản API (T086)

---

## 13. Chạy test

Chạy từ thư mục gốc của repo. Chuẩn bị giống `modules/auth/README.md` mục 11.1 (`pnpm install`, build `@tour/shared`, bật Redis).

```bash
# Unit test (không cần Redis) – gồm rate-limit.guard.spec.ts
pnpm --filter @tour/api test

# Integration test với Redis thật (mặc định redis://localhost:6379/15, xóa sạch DB 15 mỗi test)
pnpm --filter @tour/api test:int

# Chỉ chạy phần rate limit
pnpm --filter @tour/api test:int test/rate-limit.int-spec.ts
pnpm --filter @tour/api test:int -t "Rate ?[Ll]imit"

# Redis khác máy / có mật khẩu
REDIS_URL_TEST=redis://:matkhau@192.168.1.10:6379/15 pnpm --filter @tour/api test:int
```

Thử bằng tay:

```bash
# Gọi login 11 lần, lần cuối phải là 429
for i in $(seq 1 11); do
  curl -s -o /dev/null -w "%{http_code} " -X POST localhost:3000/api/auth/login \
    -H 'content-type: application/json' -d '{"email":"guide@tour.vn","password":"Guide@123"}'
done; echo

# Xem bộ đếm trong Redis
docker compose -f infra/docker-compose.yml exec redis redis-cli --scan --pattern 'rl:*'
```
