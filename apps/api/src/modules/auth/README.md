# Module `auth` – Thu hồi token bằng Redis

Tài liệu này giải thích cơ chế **blacklist access token** và **xoay vòng (rotation) refresh token** lưu trong Redis. Phần API (NestJS) **đã cài đặt và có test** – xem mục 10 (Trạng thái) và mục 11 (Chạy test). Phần Mobile và Admin Web (mục 6.3) chưa làm.

Liên quan: `docs/tour-attendance-project-structure.md` mục 4.1 (REST Auth), mục 4.4 (khóa Redis), mục 5 (nhiều bản API). Công việc T015.

---

## 1. Vấn đề của code hiện tại

| #   | Hiện trạng                                       | Hậu quả                                                                    |
| --- | ------------------------------------------------ | -------------------------------------------------------------------------- |
| 1   | Refresh token chỉ chứa `{ sub }`, không có `jti` | Không định danh được từng token; hai token ký cùng một giây giống hệt nhau |
| 2   | `refresh()` chỉ kiểm tra chữ ký                  | Refresh token bị lộ dùng được suốt 7 ngày, không có cách thu hồi           |
| 3   | Chưa có `POST /auth/logout`                      | Đăng xuất chỉ là xóa token ở client; token vẫn còn hiệu lực                |
| 4   | Admin khóa tài khoản (`isActive = false`)        | Access token đã cấp vẫn dùng được tới khi hết hạn (tối đa 15 phút)         |

JWT là **stateless**: server không nhớ đã cấp token nào, nên muốn "rút lại" một token phải lưu thêm trạng thái ở đâu đó. Ta chọn Redis vì:

- Mọi bản API (sau Nginx) cùng đọc một nơi → thu hồi ở bản A thì bản B cũng thấy ngay.
- Khóa có TTL → token hết hạn thì khóa tự biến mất, không phải dọn.
- Không chạm PostgreSQL trên đường đi của request, đúng quy tắc của dự án.

---

## 2. Ý tưởng tổng quát

Hai loại token có vòng đời khác nhau nên dùng hai chiến lược khác nhau:

| Token         | Thời hạn | Chiến lược                                                                         | Lý do                                                                                                                                |
| ------------- | -------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Access token  | 15 phút  | **Blacklist** (danh sách đen): lưu các token _bị cấm_                              | Token sống ngắn → số khóa ít, tự hết hạn. Request thường không phải tra gì ngoài một `MGET`                                          |
| Refresh token | 7 ngày   | **Allowlist theo phiên + xoay vòng**: lưu token _duy nhất được phép_ của mỗi phiên | Nếu dùng blacklist thì mỗi lần refresh phải lưu token cũ suốt 7 ngày. Allowlist chỉ cần 1 khóa/phiên, và mọi token cũ tự động bị cấm |

> Allowlist "jti hiện hành" thực chất là một blacklist ngầm: mọi refresh token có `jti` khác giá trị đang lưu đều bị coi là đã thu hồi.

### Khái niệm

- **`jti`** (JWT ID): mã ngẫu nhiên (`randomUUID()`) gắn vào mỗi token khi ký. Dùng để định danh token.
- **`sid`** (session ID): mã ngẫu nhiên sinh lúc login, đại diện cho **một thiết bị đăng nhập**. Guide đăng nhập trên điện thoại và Admin trên laptop là hai phiên khác nhau.
- **Xoay vòng**: mỗi lần gọi `/auth/refresh`, server cấp **refresh token mới** và vô hiệu hóa token cũ. Token chỉ dùng được một lần.
- **Phát hiện dùng lại (reuse detection)**: nếu một refresh token _đã bị thay_ lại được gửi lên, nghĩa là có hai bên đang giữ nó (người dùng thật và kẻ trộm). Server không biết ai là ai nên **hủy cả phiên** – cả hai cùng phải đăng nhập lại.

### Payload đề xuất

```ts
// Access token (ts = thời điểm ký tính bằng ms, xem mục 4.5)
{ sub: userId, email, fullName, role: 'ADMIN' | 'GUIDE', sid, jti, ts, iat, exp }

// Refresh token
{ sub: userId, sid, jti, iat, exp }
```

---

## 3. Khóa Redis

Hàm sinh khóa đặt trong `packages/shared/src/redis-keys.ts`. Dùng hash tag `{userId}` (giống `{roundId}` của Round) để các khóa của một User nằm cùng slot khi chạy Redis Cluster – bắt buộc vì script Lua ở mục 5 thao tác trên nhiều khóa cùng lúc.

| Khóa                              | Kiểu   | TTL                                        | Giá trị                                                                 |
| --------------------------------- | ------ | ------------------------------------------ | ----------------------------------------------------------------------- |
| `auth:bl:access:<jti>`            | String | `exp - now` của access token               | `1` – access token này bị cấm                                           |
| `auth:sess:{<userId>}:<sid>`      | String | TTL refresh theo vai trò (mục 6.2)         | `jti` của refresh token hiện hành                                       |
| `auth:sess:{<userId>}:<sid>:prev` | String | `REFRESH_GRACE_SEC` (30 s)                 | `jti` vừa bị thay                                                       |
| `auth:sess:{<userId>}:<sid>:last` | String | `REFRESH_GRACE_SEC` (30 s)                 | JSON cặp token vừa cấp (để trả lại khi gửi trùng)                       |
| `auth:user:{<userId>}:sessions`   | Set    | TTL refresh, gia hạn mỗi lần login/refresh | Các `sid` đang hoạt động                                                |
| `auth:user:{<userId>}:revoked_at` | String | `JWT_ACCESS_TTL`                           | Mốc thời gian (**ms**). Access token có claim `ts` < mốc này bị từ chối |
| `auth:reauth:{<userId>}:<sid>`    | String | `REAUTH_TTL_SEC` (5 phút)                  | `1` – phiên vừa xác thực lại, được làm thao tác nhạy cảm (mục 6.5)      |

**Bắt buộc có TTL.** `infra/redis/redis.conf` đặt `maxmemory-policy noeviction`: khi đầy RAM, Redis không tự xóa khóa mà **từ chối mọi lệnh ghi** – kể cả ghi State của Round đang mở. Một khóa auth quên TTL có thể làm hỏng điểm danh.

```ts
// packages/shared/src/redis-keys.ts (đã thêm)
export const AuthKeys = {
  accessBlacklist: (jti) => `auth:bl:access:${jti}`,
  session: (userId, sid) => `auth:sess:{${userId}}:${sid}`,
  sessionPrev: (userId, sid) => `auth:sess:{${userId}}:${sid}:prev`,
  sessionLast: (userId, sid) => `auth:sess:{${userId}}:${sid}:last`,
  userSessions: (userId) => `auth:user:{${userId}}:sessions`,
  userRevokedAt: (userId) => `auth:user:{${userId}}:revoked_at`,
  reauth: (userId, sid) => `auth:reauth:{${userId}}:${sid}`,
};
```

Sau khi sửa `packages/shared` cần build lại: `pnpm --filter @tour/shared build` (API import từ `dist/`).

---

## 4. Các luồng

### 4.1. Đăng nhập – `POST /auth/login`

```mermaid
sequenceDiagram
  participant C as Client
  participant A as API
  participant R as Redis
  C->>A: email, password
  A->>A: kiểm tra mật khẩu (PostgreSQL)
  A->>A: sinh sid, jtiAccess, jtiRefresh
  A->>R: SET auth:sess:{uid}:sid jtiRefresh EX 7d
  A->>R: SADD auth:user:{uid}:sessions sid + EXPIRE 7d
  A-->>C: accessToken, refreshToken
```

### 4.2. Gọi API thường – `JwtAuthGuard`

1. Kiểm tra chữ ký và `exp` (như hiện tại).
2. Một lượt gọi Redis: `MGET auth:bl:access:<jti> auth:user:{uid}:revoked_at`.
3. Từ chối (401) nếu:
   - khóa blacklist tồn tại, **hoặc**
   - `revoked_at` có giá trị và `payload.iat < revoked_at`.

Chi phí: thêm khoảng dưới 1 ms mỗi request trong mạng nội bộ.

### 4.3. Làm mới – `POST /auth/refresh`

```mermaid
sequenceDiagram
  participant C as Client
  participant A as API
  participant R as Redis
  C->>A: refreshToken (jti = J1)
  A->>A: verify chữ ký, lấy uid, sid, J1
  A->>A: sinh J2 và cặp token mới
  A->>R: EVALSHA rotate-refresh (J1 → J2)
  alt OK
    A-->>C: cặp token mới (J2)
  else GRACE (J1 vừa bị thay < 30 s)
    A-->>C: cặp token đã cấp lần trước (đọc từ :last)
  else REUSE_DETECTED
    A-->>C: 401, phiên bị hủy
  else SESSION_REVOKED
    A-->>C: 401, cần đăng nhập lại
  end
```

**Vì sao cần thời gian ân hạn (GRACE)?** Guide dùng app trên xe khách, mạng yếu. Kịch bản thường gặp:

1. App gửi refresh với J1. Server xoay sang J2 nhưng phản hồi bị mất do mạng.
2. App tự gửi lại J1.
3. Không có ân hạn → server thấy J1 ≠ J2 → kết luận "bị trộm" → hủy phiên → **Guide bị đăng xuất giữa lúc điểm danh**.

Có ân hạn: trong 30 giây sau khi xoay, nếu J1 quay lại thì server trả lại đúng cặp token đã cấp (J2), không cấp thêm và không hủy phiên. Sau 30 giây, J1 quay lại mới bị coi là dùng lại.

### 4.4. Đăng xuất – `POST /auth/logout` (cần access token)

- `SET auth:bl:access:<jti> 1 EX <exp - now>` – cấm ngay access token đang dùng.
- `DEL auth:sess:{uid}:sid` (+ `:prev`, `:last`) – refresh token của phiên này hết hiệu lực.
- `SREM auth:user:{uid}:sessions sid`.

### 4.5. Thu hồi toàn bộ – đăng xuất mọi thiết bị, đổi mật khẩu, Admin khóa tài khoản

- `SET auth:user:{uid}:revoked_at <nowMs> EX <JWT_ACCESS_TTL>` – làm **trước** bước xóa phiên để chặn ngay mọi access token.
- Lấy mọi `sid` trong `auth:user:{uid}:sessions`, `DEL` các khóa phiên tương ứng, rồi `DEL` Set.

Dùng mốc `revoked_at` thay vì blacklist từng access token vì server **không biết** đã cấp những access token nào (không lưu). Mốc thời gian cấm tất cả token cấp trước nó. TTL bằng thời hạn access token là đủ: sau 15 phút mọi token cũ đã tự hết hạn.

**Vì sao dùng claim `ts` (ms) thay vì `iat` (giây)?** Nếu so `iat < revoked_at` theo giây thì token ký **cùng giây** với lúc thu hồi lọt qua; còn so `iat <= revoked_at` thì người dùng đổi mật khẩu rồi đăng nhập lại ngay trong giây đó sẽ bị chặn suốt 15 phút. Ghi thêm `ts = Date.now()` vào access token và lưu `revoked_at` theo ms giải quyết cả hai. Token cũ không có `ts` thì dùng `iat × 1000`.

---

## 5. Script Lua xoay vòng (`lua/rotate-refresh-script.ts`)

Phải nguyên tử: nếu hai request refresh cùng J1 tới hai bản API cùng lúc mà không dùng Lua, cả hai có thể đọc thấy "J1 hợp lệ" và cùng cấp token mới → một phiên có hai refresh token sống.

```lua
-- KEYS[1]=auth:sess:{uid}:sid   KEYS[2]=...:prev   KEYS[3]=...:last
-- KEYS[4]=auth:user:{uid}:sessions
-- ARGV[1]=oldJti  ARGV[2]=newJti  ARGV[3]=refreshTtlSec  ARGV[4]=sid
-- ARGV[5]=graceSec  ARGV[6]=newTokensJson
local cur = redis.call('GET', KEYS[1])
if not cur then
  return {'SESSION_REVOKED'}
end

if cur ~= ARGV[1] then
  -- token cũ quay lại trong thời gian ân hạn: trả lại cặp đã cấp
  if redis.call('GET', KEYS[2]) == ARGV[1] then
    local last = redis.call('GET', KEYS[3])
    if last then return {'GRACE', last} end
  end
  -- ngoài ân hạn: coi là bị trộm, hủy cả phiên
  redis.call('DEL', KEYS[1], KEYS[2], KEYS[3])
  redis.call('SREM', KEYS[4], ARGV[4])
  return {'REUSE_DETECTED'}
end

local grace = tonumber(ARGV[5])
redis.call('SET', KEYS[2], ARGV[1], 'EX', grace)
redis.call('SET', KEYS[3], ARGV[6], 'EX', grace)
redis.call('SET', KEYS[1], ARGV[2], 'EX', tonumber(ARGV[3]))
redis.call('EXPIRE', KEYS[4], tonumber(ARGV[3]))  -- gia hạn danh sách phiên
return {'OK'}
```

Ghi chú:

- Cặp token mới được ký **trước** khi gọi script (truyền vào `ARGV[6]`). Nếu kết quả không phải `OK` thì bỏ cặp vừa ký.
- `:last` chứa refresh token dạng rõ trong 30 giây. Chấp nhận được với đồ án; production có thể mã hóa giá trị này.
- Nạp script một lần bằng `client.defineCommand('rotateRefresh', { numberOfKeys: 4, lua })` của ioredis (lấy client qua `RedisService.getClient()`).
- Script để trong file `.ts` (export chuỗi) thay vì `.lua` để `nest build` không phải cấu hình copy asset.
- Đánh đổi của ân hạn: ai giữ refresh token cũ trong 30 giây sau khi xoay cũng nhận được cặp token mới. Chấp nhận được vì cửa sổ rất ngắn; muốn chặt hơn thì giảm `REFRESH_GRACE_SEC`.

---

## 6. Chính sách phiên theo vai trò

### 6.1. Câu hỏi: tắt app có nên bắt nhập lại mật khẩu?

Bắt nhập lại mật khẩu chỉ có một lợi ích thật: chặn **người khác cầm điện thoại** của Guide. Nó không giúp gì khi token bị đánh cắp qua mạng (đã có xoay vòng token xử lý), cũng không giúp khi máy có mã độc (mã độc ghi lại được mật khẩu lúc gõ).

Với dự án này, cái giá lại rất cao:

| Vấn đề             | Giải thích                                                                                                                                                               |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Đăng nhập cần mạng | Guide mở lại app ở vùng mất sóng thì không kiểm tra được mật khẩu với server → không vào được app → **không điểm danh offline được**, outbox SQLite vô dụng đúng lúc cần |
| Mật khẩu yếu đi    | Bị bắt gõ liên tục, người dùng chọn mật khẩu dễ gõ như `123456`                                                                                                          |
| Chậm thao tác      | Guide mở/tắt app nhiều lần trong lúc đếm khách                                                                                                                           |

**Kết luận:** bảo vệ máy bị cầm nhầm bằng **xác thực tại thiết bị** (sinh trắc học, PIN), không bằng **đăng nhập lại với server**.

### 6.2. Bảng chính sách

|                              | Guide (Mobile)                                            | Admin (Web)                                                |
| ---------------------------- | --------------------------------------------------------- | ---------------------------------------------------------- |
| Access token                 | 15 phút                                                   | 15 phút                                                    |
| Refresh token                | 7 ngày (`JWT_REFRESH_TTL_GUIDE`)                          | 12 giờ (`JWT_REFRESH_TTL_ADMIN`)                           |
| Nơi lưu refresh token        | `expo-secure-store` (Keychain iOS / Keystore Android)     | Cookie `HttpOnly; Secure; SameSite=Strict; Path=/api/auth` |
| Nơi lưu access token         | Bộ nhớ app (biến), không ghi xuống đĩa                    | Bộ nhớ trang (biến), không dùng `localStorage`             |
| Khi mở lại app / trình duyệt | Khóa app: Face ID, vân tay hoặc PIN máy, rồi refresh ngầm | Cookie còn hạn thì vào thẳng; hết 12 giờ thì đăng nhập lại |
| Khi offline                  | Vào được sau khi mở khóa máy; dùng snapshot + outbox      | Không hỗ trợ offline                                       |
| "Ghi nhớ đăng nhập"          | Mặc định bật                                              | Không có                                                   |

Lý do Admin chặt hơn: quyền cao hơn (mở/đóng Round, sửa Trip, quản lý tài khoản), và hay dùng máy tính dùng chung ở văn phòng. Admin cũng luôn có mạng nên không vướng vấn đề offline.

Thời hạn refresh token **ghi theo vai trò lúc login**: `generateTokens()` chọn TTL theo `role`, và TTL của khóa `auth:sess:{uid}:sid` (mục 3) cũng lấy theo đó.

### 6.3. Khóa app trên Mobile (`apps/mobile`)

Dùng `expo-local-authentication`:

```text
Mở app / app trở lại foreground sau > APP_LOCK_AFTER_SEC
  → authenticateAsync() (Face ID / vân tay / PIN máy)
     ├─ thành công → có mạng: gọi /auth/refresh ngầm
     │              → mất mạng: vào thẳng, dùng snapshot SQLite, lệnh vào outbox
     └─ thất bại / hủy → ở lại màn hình khóa (không xóa token)
Máy chưa cài khóa màn hình → bắt Guide nhập mật khẩu tài khoản (cần mạng)
```

- Kiểm tra diễn ra **trên máy**, không cần mạng.
- `APP_LOCK_AFTER_SEC` gợi ý 5 phút: chuyển sang Zalo trả lời tin nhắn rồi quay lại thì không bị hỏi lại.
- Sinh trắc học chỉ "mở khóa" app; nó không thay thế token. Server vẫn kiểm tra token như bình thường.

### 6.4. Cookie cho Admin Web

Refresh token để trong cookie `HttpOnly` thì JavaScript của trang (kể cả mã độc chèn qua lỗi XSS) **không đọc được**. Thay đổi cần làm:

- `POST /auth/login` và `/auth/refresh` với Admin: đặt refresh token bằng `Set-Cookie`, body chỉ trả access token.
- `/auth/refresh` đọc refresh token từ cookie nếu body không có (Mobile vẫn gửi trong body).
- `Path=/api/auth` để cookie chỉ gửi kèm các route auth, không đi theo mọi request.
- `SameSite=Strict` chống CSRF cho `/auth/refresh`; vì Admin Web và API cùng tên miền sau Nginx nên không vướng.
- `POST /auth/logout` xóa cookie (`Max-Age=0`).

### 6.5. Xác thực lại cho thao tác nhạy cảm (re-authentication)

Thay vì bắt nhập mật khẩu mỗi lần mở app, chỉ bắt nhập **ngay trước thao tác nguy hiểm**:

| Thao tác                | Vai trò                                              |
| ----------------------- | ---------------------------------------------------- |
| Đổi mật khẩu            | mọi vai trò (đã có sẵn trong form: nhập mật khẩu cũ) |
| Đóng Round              | Admin                                                |
| Xóa Trip, xóa tài khoản | Admin                                                |
| Đổi vai trò người dùng  | Admin                                                |

Cơ chế:

1. Client gọi `POST /auth/reauth` với mật khẩu.
2. Server kiểm tra mật khẩu, rồi `SET auth:reauth:{<userId>}:<sid> 1 EX 300` (hiệu lực 5 phút).
3. Route nhạy cảm gắn `@RequireReauth()`; guard kiểm tra khóa trên, thiếu thì trả `403` với mã `REAUTH_REQUIRED` để client hiện hộp nhập mật khẩu.

Khóa có TTL nên tuân thủ quy tắc `noeviction` ở mục 3.

### 6.6. Khi Guide mất điện thoại

1. Guide báo Admin.
2. Admin vào Admin Web → Tài khoản → "Đăng xuất mọi thiết bị" (hoặc khóa tài khoản).
3. Server chạy luồng 4.5: xóa mọi phiên và đặt `revoked_at`. Trong vòng **một request**, máy bị mất không gọi được API; nếu đang offline thì lần đầu có mạng sẽ bị `401`.
4. Ngắt kết nối MQTT của User qua REST API của EMQX (mục 8).

Lưu ý: lệnh điểm danh **đang nằm trong outbox** của máy bị mất sẽ không gửi lên được nữa. Đây là đánh đổi chấp nhận được; Admin có thể điểm danh bù trên Admin Web.

---

## 7. Cấu trúc file

```text
packages/shared/src/redis-keys.ts              # + AuthKeys, RateLimitKeys
apps/api/src/
├─ config/jwt.config.ts                        # + TTL theo vai trò, grace, reauth, tên cookie
├─ config/env.validation.ts                    # + biến mới; chặn secret mặc định khi production
├─ common/
│  ├─ decorators/current-user.decorator.ts     # JwtPayload + sid, jti, ts, iat, exp
│  ├─ decorators/require-reauth.decorator.ts   # MỚI: @RequireReauth()
│  ├─ guards/jwt-auth.guard.ts                 # + kiểm tra blacklist / revoked_at (mục 4.2)
│  └─ utils/{duration,cookie}.util.ts          # MỚI: đổi "15m" → giây; đọc header Cookie
└─ modules/
   ├─ auth/
   │  ├─ README.md                             # tài liệu này
   │  ├─ auth.module.ts                        # import TokenStoreModule, export ReauthGuard
   │  ├─ auth.controller.ts                    # + logout, logout-all, reauth; cookie cho Admin
   │  ├─ auth.service.ts                       # login/refresh/logout/reauth
   │  ├─ token-store.module.ts                 # MỚI: tách riêng để UsersModule dùng được
   │  ├─ token-store.service.ts                # MỚI: mọi thao tác Redis của phiên
   │  ├─ reauth.guard.ts                       # MỚI: mục 6.5
   │  ├─ lua/rotate-refresh-script.ts          # MỚI: script mục 5
   │  └─ dto/reauth.dto.ts                     # MỚI
   └─ users/
      ├─ users.module.ts                       # import TokenStoreModule
      └─ users.service.ts                      # update(): thu hồi phiên khi đổi mật khẩu / khóa / đổi vai trò
apps/api/test/
├─ token-store.int-spec.ts                     # MỚI
├─ auth.int-spec.ts                            # MỚI
└─ helpers/                                    # MỚI: Redis test, UsersService giả, dựng app test
```

### Endpoint

| Endpoint                                 | Cần đăng nhập | Ghi chú                                                                                                                                                             |
| ---------------------------------------- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/auth/login`                   | không         | Guide: trả `accessToken` + `refreshToken`. Admin: `refreshToken` nằm trong cookie `tour_rt`                                                                         |
| `POST /api/auth/refresh`                 | không         | Body `{ refreshToken }` (Mobile) hoặc cookie (Admin Web)                                                                                                            |
| `POST /api/auth/logout`                  | có            | Đăng xuất thiết bị hiện tại                                                                                                                                         |
| `POST /api/auth/logout-all`              | có            | Đăng xuất mọi thiết bị                                                                                                                                              |
| `POST /api/auth/reauth`                  | có            | Body `{ password }`, mở khóa thao tác nhạy cảm trong `REAUTH_TTL_SEC`                                                                                               |
| `GET /api/auth/me`                       | có            | Trả payload của access token                                                                                                                                        |
| `POST /api/auth/change-password`         | có            | Body `{ currentPassword, newPassword, logoutOthers? }`. Không bắt buộc – người dùng tự đổi khi muốn. Sai mật khẩu → `400 WRONG_PASSWORD`, yếu → `400 WEAK_PASSWORD` |
| `POST /api/auth/forgot-password`         | không         | Body `{ email }` → luôn `202` cùng một câu (không lộ email nào có tài khoản). Gửi email chứa link xác nhận, hiệu lực 60 phút                                        |
| `POST /api/auth/forgot-password/confirm` | không         | Body `{ token }` (từ link) → sinh mật khẩu mới, gửi email, đăng xuất mọi thiết bị. Token sai / đã dùng → `400 TOKEN_INVALID`                                        |

Header `X-Client` (`admin-web` / `guide-app`) và `X-Platform` khi đăng nhập được lưu vào `auth:sess:meta` để Admin xem "Thiết bị đang đăng nhập". Tài khoản bị khóa đăng nhập đúng mật khẩu → `401 ACCOUNT_LOCKED`.
Quản lý tài khoản (`/api/users`) xem [`../users/README.md`](../users/README.md).

Dùng `@RequireReauth()` cho route nhạy cảm (module chứa route phải import `AuthModule`):

```ts
@RequireReauth()
@Post('rounds/:id/close')
close(@Param('id') id: string) { ... }
```

Chưa gắn vào route nào vì các route đóng Round, xóa Trip chưa có. Lưu ý: `UsersController` hiện **chưa có guard nào** (ai cũng gọi được); nên thêm `@UseGuards(JwtAuthGuard, RolesGuard) @Roles('ADMIN')` trước khi đưa lên server thật.

### Biến môi trường mới

| Biến                    | Mặc định  | Ghi chú                                       |
| ----------------------- | --------- | --------------------------------------------- |
| `REFRESH_GRACE_SEC`     | `30`      | Thời gian ân hạn khi gửi lại refresh token cũ |
| `JWT_REFRESH_TTL_GUIDE` | `7d`      | Thay cho `JWT_REFRESH_TTL` chung (mục 6.2)    |
| `JWT_REFRESH_TTL_ADMIN` | `12h`     |                                               |
| `REAUTH_TTL_SEC`        | `300`     | Hiệu lực của xác thực lại (mục 6.5)           |
| `REFRESH_COOKIE_NAME`   | `tour_rt` | Tên cookie chứa refresh token của Admin       |

Phía Mobile (cấu hình app, không phải `.env` của API): `APP_LOCK_AFTER_SEC` = `300`.

Đã thêm vào `.env.example` và `config/env.validation.ts`, đọc qua `config/jwt.config.ts`. `JWT_REFRESH_TTL` cũ vẫn dùng được (làm mặc định cho Guide).

---

## 8. Các trường hợp cần lưu ý

| Tình huống                                  | Cách xử lý                                                                                                                                                                                                                                       |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Redis không kết nối được                    | `/auth/refresh` và `JwtAuthGuard` trả 503. `/health/ready` đã kiểm tra Redis nên Nginx ngừng gửi request tới bản đó. Điểm danh cũng cần Redis nên không có lý do "bỏ qua kiểm tra"                                                               |
| Guide offline lâu hơn 7 ngày                | Refresh token hết hạn → đăng nhập lại. Outbox SQLite vẫn giữ lệnh, gửi sau khi đăng nhập                                                                                                                                                         |
| Kết nối MQTT                                | Nếu EMQX tự xác thực JWT thì blacklist trong Redis **không** ngắt kết nối MQTT đang mở. Khi thu hồi, gọi REST API của EMQX để ngắt client của User đó (làm ở GĐ4, module `realtime`)                                                             |
| Secret mặc định                             | `env.validation.ts` từ chối khởi động khi `NODE_ENV=production` mà `JWT_*_SECRET` vẫn là giá trị mẫu `..._change_in_production`                                                                                                                  |
| Token cấp trước khi nâng cấp                | Không có `jti`/`sid` → 401 một lần, app tự chuyển sang đăng nhập lại                                                                                                                                                                             |
| Lỗi `NOPERM No permissions to access a key` | Redis dùng chung có ACL chỉ cho phép một vùng khóa (ví dụ `~phamquangnam*`). Đặt `Redis_Key_Prefix=phamquangnam:` trong `.env`; ioredis tự thêm tiền tố vào mọi khóa, kể cả `KEYS[]` của script Lua. Hash tag `{userId}` vẫn giữ nguyên tác dụng |

---

## 9. Kiểm thử (T080)

| #   | Kịch bản                                                                                                                                  | File test                                     |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| 1   | Dùng lại refresh cũ **sau** thời gian ân hạn → 401, phiên bị hủy, refresh mới cũng hết hiệu lực                                           | `token-store.int-spec.ts`, `auth.int-spec.ts` |
| 2   | Refresh cũ gửi lại **trong** thời gian ân hạn → nhận đúng cặp token lần trước                                                             | `token-store.int-spec.ts`, `auth.int-spec.ts` |
| 3   | 10 request refresh song song cùng `jti` → đúng 1 lần cấp token mới                                                                        | `token-store.int-spec.ts`                     |
| 4   | Logout → access token cũ bị 401 ngay; chỉ ảnh hưởng thiết bị hiện tại                                                                     | `auth.int-spec.ts`                            |
| 5   | Logout-all / khóa tài khoản → mọi phiên 401, User khác không ảnh hưởng; đăng nhập lại dùng được                                           | `auth.int-spec.ts`, `token-store.int-spec.ts` |
| 6   | Mọi khóa `auth:*` đều có TTL                                                                                                              | `token-store.int-spec.ts`                     |
| 7   | Admin: refresh token chỉ trong cookie `HttpOnly; SameSite=Strict; Path=/api/auth`, Max-Age 12 giờ; refresh bằng cookie; logout xóa cookie | `auth.int-spec.ts`                            |
| 8   | Chưa reauth → `403 REAUTH_REQUIRED`; reauth đúng → 200; hết hạn → lại 403; không áp sang thiết bị khác                                    | `auth.int-spec.ts`                            |
| 9   | Đổi mật khẩu / khóa / đổi vai trò gọi thu hồi phiên; đổi tên thì không                                                                    | `test/users.int-spec.ts`                      |
| 10  | Token phiên bản cũ (không `jti`) bị 401; refresh token giả → 401                                                                          | `auth.int-spec.ts`                            |
| 11  | Mobile: tắt mạng, mở khóa sinh trắc học → vào được màn hình điểm danh                                                                     | chưa có (làm cùng app Mobile)                 |

`auth.int-spec.ts` dựng ứng dụng NestJS thật (controller, guard, rate limit, Redis thật) nhưng thay `UsersService` bằng bản giả trong bộ nhớ, nên **không cần PostgreSQL**. Thời gian ân hạn và reauth được rút còn 1 giây trong test (`test/helpers/setup-env.ts`).

---

## 10. Trạng thái

- [x] `redis-keys.ts` bổ sung `AuthKeys`
- [x] `TokenStoreService` + `rotate-refresh-script.ts`
- [x] `auth.service.ts` thêm `sid`, `jti`, `ts`; dùng `TokenStoreService`
- [x] `JwtAuthGuard` kiểm tra blacklist và `revoked_at`
- [x] Endpoint `logout`, `logout-all`, `reauth`
- [x] Thu hồi phiên khi đổi mật khẩu, khóa tài khoản, đổi vai trò
- [x] TTL refresh theo vai trò (mục 6.2)
- [x] Cookie `HttpOnly` cho Admin (phía API, mục 6.4)
- [x] `@RequireReauth()` (mục 6.5) – chờ gắn vào route đóng Round / xóa Trip
- [x] Test mục 9 (trừ #11)
- [ ] Admin Web: gọi `/api/auth/refresh` với `credentials: 'include'` khi gặp 401, không lưu refresh token
- [ ] Mobile: khóa app bằng `expo-local-authentication`, lưu token bằng `expo-secure-store` (mục 6.3)
- [ ] Ngắt kết nối MQTT khi thu hồi (GĐ4, module `realtime`)

---

## 11. Chạy test

Chạy từ thư mục gốc của repo.

### 11.1. Chuẩn bị (một lần)

```bash
pnpm install
pnpm --filter @tour/shared build                    # API import AuthKeys từ packages/shared/dist
docker compose -f infra/docker-compose.yml up -d redis
```

### 11.2. Unit test – không cần Redis, PostgreSQL

```bash
pnpm --filter @tour/api test
```

Gồm `duration.util.spec.ts`, `cookie.util.spec.ts`, `rate-limit.guard.spec.ts`. CI chạy lệnh này.

### 11.3. Integration test – cần Redis

```bash
pnpm --filter @tour/api test:int
```

- Mặc định dùng `redis://localhost:6379/15` (database số 15) và **xóa sạch DB 15** trước mỗi test. Dữ liệu dev ở DB 0 không bị ảnh hưởng; helper từ chối chạy nếu trỏ vào DB 0.
- Redis có mật khẩu hoặc ở máy khác:

  ```bash
  REDIS_URL_TEST=redis://:matkhau@192.168.1.10:6379/15 pnpm --filter @tour/api test:int
  ```

- Chạy riêng một file hoặc một nhóm test:

  ```bash
  pnpm --filter @tour/api test:int test/token-store.int-spec.ts
  pnpm --filter @tour/api test:int -t "ân hạn"
  ```

### 11.4. Chạy tất cả

```bash
pnpm --filter @tour/api test:all        # unit + integration
pnpm --filter @tour/api test:cov        # unit kèm độ phủ code
```

### 11.5. Thử bằng tay với API thật

```bash
pnpm dev:infra && pnpm --filter @tour/api dev

# Tạo Guide: dùng trang Tài khoản trên Admin Web (mật khẩu được gửi qua email;
# MAIL_TRANSPORT=log thì in ra console của API). /api/users chỉ Admin gọi được.

# Đăng nhập, xem header X-RateLimit-*
curl -i -X POST localhost:3000/api/auth/login -H 'content-type: application/json' \
  -d '{"email":"guide@tour.vn","password":"Guide@123"}'

# Xem khóa trong Redis
docker compose -f infra/docker-compose.yml exec redis redis-cli --scan --pattern 'auth:*'
```
