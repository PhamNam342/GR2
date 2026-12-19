# Cấu trúc dự án – Real-time Tour Management & Attendance System

Tài liệu này giúp bạn bắt đầu code ngay: cây thư mục monorepo, vai trò từng module, hợp đồng giữa các thành phần (REST, MQTT, Redis), cấu hình chạy cục bộ và **cân bằng tải**. Mục ghi _(GĐx – chưa có)_ là phần sẽ làm ở giai đoạn sau; các mục còn lại khớp với code hiện tại.

Đối chiếu với kế hoạch: mỗi module có ghi mã công việc trong file Excel `tour-attendance-ke-hoach-thuc-hien.xlsx` (ví dụ T041).

---

## 1. Cây thư mục (monorepo)

Công cụ: **pnpm workspaces** _(đề xuất)_. Mỗi ứng dụng là một package riêng, dùng chung `packages/shared`.

```text
tour-attendance/
├─ apps/
│  ├─ api/                         # NestJS – Coordinator duy nhất
│  │  ├─ src/
│  │  │  ├─ main.ts, app.module.ts, app.setup.ts
│  │  │  ├─ config/                # đọc và kiểm tra biến môi trường
│  │  │  ├─ common/
│  │  │  │  ├─ access/             # AccessActor, lỗi ROUND_NOT_FOUND / ROUND_FORBIDDEN dùng chung
│  │  │  │  ├─ decorators/, guards/ # JWT, RBAC, reauth
│  │  │  │  ├─ rate-limit/, redis/
│  │  │  │  └─ utils/              # cookie, duration, password, uuid
│  │  │  ├─ database/              # kết nối PostgreSQL, entities/, migrations/
│  │  │  └─ modules/
│  │  │     ├─ auth/               # đăng nhập, JWT, refresh token (Redis), reauth
│  │  │     ├─ users/              # users, roles
│  │  │     ├─ trips/              # tạo / nháp Trip (Admin); trip-query: xem Trip (Admin + Guide)
│  │  │     │  └─ access/          # TripAccessService – Guide có thuộc Trip không
│  │  │     ├─ buses/              # danh mục xe, ảnh xe (Cloudinary / thư mục uploads)
│  │  │     ├─ rounds/             # vòng đời Round: mở, đóng, lịch tự mở, snapshot
│  │  │     ├─ attendance/         # Coordinator: nhận lệnh MQTT, kiểm tra, áp State (Redis)
│  │  │     ├─ round-state/        # Redis: State, buffer Event, script Lua
│  │  │     ├─ backup/             # đóng Round: ghi round_attendance, round_events
│  │  │     ├─ realtime/           # MQTT: publish, subscribe
│  │  │     ├─ sheets/             # đọc / ghi Google Sheet, xem trước import
│  │  │     ├─ health/             # /health/live, /health/ready
│  │  │     ├─ stats/              # (GĐ14 – chưa có) View và truy vấn thống kê
│  │  │     └─ notifications/      # (GĐ10–12 – chưa có) thông báo Conflict, đi nhầm xe
│  │  ├─ test/                     # integration (*.int-spec.ts) và e2e
│  │  └─ Dockerfile
│  ├─ admin-web/                   # React + TypeScript + Vite
│  │  └─ src/
│  │     ├─ app/                   # bảng route
│  │     ├─ pages/                 # mỗi route một page, mỏng
│  │     ├─ features/              # create-trip (+ manual/), trip-detail, buses, trips-list
│  │     ├─ components/            # AdminLayout, Sidebar, TopBar, ui/ (Design system)
│  │     ├─ lib/                   # api client, realtime (MQTT WebSocket), format
│  │     └─ styles/                # admin-ui.css (dùng chung), landing, login
│  └─ mobile/                      # React Native (Expo Router) – app Tour Guide
│     └─ src/
│        ├─ app/                   # route; mỗi file chỉ re-export màn hình từ features/
│        ├─ features/              # auth, trips, attendance (RoundScreen + components/)
│        ├─ realtime/              # MQTT client, trạng thái Round
│        ├─ storage/               # SecureStore + cache; (GĐ8) SQLite snapshot, outbox
│        ├─ components/            # ui dùng chung
│        └─ lib/                   # api (phiên + REST), config, theme, use-fetch
├─ packages/
│  └─ shared/                      # dùng chung cho api, admin-web, mobile
│     └─ src/
│        ├─ events.ts              # kiểu Event / REST response
│        ├─ topics.ts              # tên topic MQTT
│        ├─ redis-keys.ts          # hàm sinh khóa Redis
│        ├─ enums.ts               # trạng thái, nhãn, countByStatus
│        ├─ sheet-import.ts        # dữ liệu import từ Sheet
│        └─ validators.ts          # schema kiểm tra dữ liệu (zod)
├─ apps-script/
│  ├─ create-trip-sheet/Code.gs    # Web app tạo Google Sheet cho Trip nhập thủ công (đang dùng)
│  └─ src/, appsscript.json        # (GĐ4 – khung) đồng bộ hai chiều Sheet ↔ NestJS qua clasp
├─ infra/
│  ├─ docker-compose.yml           # PostgreSQL, Redis, EMQX (chạy khi code)
│  ├─ docker-compose.scale.yml     # thêm api x2 và nginx (cân bằng tải)
│  ├─ nginx/nginx.conf
│  ├─ postgres/init.sql
│  └─ redis/redis.conf             # bật AOF
├─ scripts/
│  ├─ simulate-clients.ts          # giả lập nhiều Guide cùng điểm danh (kiểm thử đồng thời)
│  ├─ check-*.mjs, migration-*.mjs, reset-db.mjs
│  └─ legacy/setup_v2.sh           # script khởi tạo monorepo ban đầu (chỉ để tham khảo)
├─ docs/                           # tài liệu thiết kế, kế hoạch (xlsx), mẫu Sheet
├─ .github/workflows/ci.yml        # lint, test, build (T016)
├─ .env.example
├─ package.json, pnpm-workspace.yaml, tsconfig.base.json
└─ README.md
```

> Cập nhật 12/2026 theo code thật. Nguyên tắc: chia theo nghiệp vụ; phụ thuộc một chiều
> (`attendance`, `rounds` → `trips/access`; `trips` không phụ thuộc ngược); file route / page mỏng;
> không tạo thư mục trước khi có code.

---

## 2. Module NestJS ↔ bảng CSDL ↔ công việc

| Module          | Bảng CSDL liên quan                      | Trách nhiệm chính                                       | Công việc            |
| --------------- | ---------------------------------------- | ------------------------------------------------------- | -------------------- |
| `auth`          | `users`, `roles`                         | Đăng nhập, JWT, phân quyền Admin/Guide                  | T015                 |
| `users`         | `users`, `user_settings`                 | Hồ sơ, đổi mật khẩu, cài đặt                            | T070                 |
| `catalog`       | `buses`, `passengers`                    | Danh mục dùng lại giữa các Trip                         | T021                 |
| `trips`         | `trips`, `trip_buses`, `trip_passengers` | Tạo Trip, xe, hành khách, xe dự kiến, tham gia, ghi chú | T022, T024, T025     |
| `rounds`        | `rounds`, `round_bus_guides`             | Round, Guide theo xe, mở Round                          | T023, T040           |
| `attendance`    | không ghi PostgreSQL                     | Luồng Auth → Idempotency → Validate → Version check     | T041, T048           |
| `round-state`   | không (Redis)                            | State từng Passenger, buffer Event, Lua nguyên tử       | T042                 |
| `realtime`      | không                                    | MQTT publish/subscribe, xác thực, ACL                   | T043                 |
| `sheets`        | `trips.sheet_url`                        | Xem trước import, webhook, đẩy thay đổi sang Sheet      | T030–T032, T050–T052 |
| `backup`        | `round_attendance`, `round_events`       | Đóng Round, ghi theo lô trong một transaction           | T060, T061           |
| `stats`         | các View                                 | Thống kê Round và Trip                                  | T061, T062           |
| `notifications` | không                                    | Thông báo qua MQTT                                      | T073                 |
| `health`        | không                                    | Kiểm tra sống/sẵn sàng cho cân bằng tải                 | T013                 |

Quy tắc: `attendance`, `round-state`, `realtime` **không truy cập PostgreSQL** khi Round đang mở. Chỉ `rounds` (mở Round) đọc PostgreSQL, và `backup` ghi PostgreSQL khi đóng Round.

---

## 3. Chạy cục bộ

### 3.1. Biến môi trường (`.env.example`)

| Biến                                      | Ví dụ                                      | Ghi chú                                       |
| ----------------------------------------- | ------------------------------------------ | --------------------------------------------- |
| `NODE_ENV`                                | `development`                              |                                               |
| `API_PORT`                                | `3000`                                     |                                               |
| `DATABASE_URL`                            | `postgres://tour:tour@localhost:5432/tour` |                                               |
| `REDIS_URL`                               | `redis://localhost:6379`                   |                                               |
| `MQTT_URL`                                | `mqtt://localhost:1883`                    | API kết nối trực tiếp broker                  |
| `MQTT_WS_URL`                             | `ws://localhost:8083/mqtt`                 | Mobile và Admin dùng WebSocket                |
| `MQTT_USERNAME`, `MQTT_PASSWORD`          |                                            | Tài khoản dịch vụ của API                     |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` |                                            | Đặt giá trị dài, ngẫu nhiên, không commit     |
| `JWT_ACCESS_TTL`, `JWT_REFRESH_TTL`       | `15m`, `7d`                                |                                               |
| `SHEETS_WEBHOOK_SECRET`                   |                                            | Khóa ký webhook từ Apps Script                |
| `APPS_SCRIPT_WEBAPP_URL`                  |                                            | URL Web App để NestJS đẩy thay đổi sang Sheet |

### 3.2. `pnpm-workspace.yaml`

```yaml
packages:
  - 'apps/*'
  - 'packages/*'
```

### 3.3. `infra/docker-compose.yml` (chỉ hạ tầng, API chạy bằng `pnpm dev`)

```yaml
services:
  postgres:
    image: postgres:16
    environment:
      POSTGRES_USER: tour
      POSTGRES_PASSWORD: tour
      POSTGRES_DB: tour
    ports: ['5432:5432']
    volumes: ['pgdata:/var/lib/postgresql/data']
    healthcheck:
      test: ['CMD-SHELL', 'pg_isready -U tour']
      interval: 5s
      retries: 10

  redis:
    image: redis:7
    command: ['redis-server', '/usr/local/etc/redis/redis.conf']
    ports: ['6379:6379']
    volumes:
      - ./redis/redis.conf:/usr/local/etc/redis/redis.conf:ro
      - redisdata:/data

  emqx:
    image: emqx/emqx:5
    ports:
      - '1883:1883' # MQTT (API)
      - '8083:8083' # MQTT qua WebSocket (Mobile, Admin)
      - '18083:18083' # Dashboard quản trị
    volumes: ['emqxdata:/opt/emqx/data']

volumes:
  pgdata:
  redisdata:
  emqxdata:
```

`infra/redis/redis.conf`:

```conf
appendonly yes
appendfsync everysec
```

### 3.4. Lệnh bắt đầu

```bash
pnpm install
docker compose -f infra/docker-compose.yml up -d
cp .env.example .env                       # rồi chỉnh giá trị
pnpm --filter api migration:run            # tạo 10 bảng (docs/database.md)
pnpm --filter api seed                     # dữ liệu mẫu
pnpm --filter api dev                      # API tại http://localhost:3000
pnpm --filter admin-web dev                # Admin Web
pnpm --filter mobile start                 # app Guide
```

Tên script `migration:run`, `seed`, `dev` là quy ước đề xuất, bạn định nghĩa trong `package.json` của từng package.

---

## 4. Hợp đồng giữa các thành phần _(đề xuất)_

### 4.1. REST API (NestJS, tiền tố `/api`)

| Nhóm            | Endpoint                                                                               | Quyền                    |
| --------------- | -------------------------------------------------------------------------------------- | ------------------------ |
| Auth            | `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`                          | công khai / đã đăng nhập |
| Hồ sơ           | `GET/PATCH /me`, `POST /me/password`, `GET/PATCH /me/settings`                         | mọi vai trò              |
| Danh mục        | `GET/POST/PATCH/DELETE /buses`, `/passengers`                                          | Admin                    |
| Trip            | `GET/POST /trips`, `GET/PATCH /trips/:id`                                              | Admin (Guide chỉ đọc)    |
| Thành phần Trip | `/trips/:id/rounds`, `/trips/:id/buses`, `/trips/:id/passengers`, `/rounds/:id/guides` | Admin                    |
| Import Sheet    | `POST /trips/:id/sheet/preview`, `POST /trips/:id/sheet/import`                        | Admin                    |
| Round           | `POST /rounds/:id/open`, `POST /rounds/:id/close`                                      | Admin                    |
| Snapshot        | `GET /rounds/:id/snapshot`                                                             | Admin, Guide             |
| Thống kê        | `GET /trips/:id/summary`, `GET /rounds/:id/summary`                                    | Admin, Guide             |
| Webhook         | `POST /sheets/webhook` (ký bằng `SHEETS_WEBHOOK_SECRET`)                               | Apps Script              |
| Sức khỏe        | `GET /health/live`, `GET /health/ready`                                                | nội bộ, cân bằng tải     |

Quy tắc đóng Round: lỗi ghi PostgreSQL thì trả lỗi và **giữ nguyên dữ liệu trong Redis** để thử lại.

### 4.2. MQTT

| Topic                                    | Hướng          | Nội dung                                          |
| ---------------------------------------- | -------------- | ------------------------------------------------- |
| `tour/{tripId}/round/{roundId}/commands` | Mobile → API   | Lệnh điểm danh hoặc đổi phân công (Event mục 4.3) |
| `tour/{tripId}/round/{roundId}/events`   | API → tất cả   | Event đã áp dụng (delta + version)                |
| `tour/{tripId}/round/{roundId}/status`   | API → tất cả   | `ROUND_OPENED`, `ROUND_CLOSED`                    |
| `tour/{tripId}/notify/{userId}`          | API → một User | Thông báo cá nhân                                 |

- API đăng ký topic `commands` bằng **shared subscription** (MQTT 5): `$share/api/tour/+/round/+/commands`. Mỗi lệnh chỉ một bản API xử lý, nhờ đó chạy nhiều bản API được (mục 5).
- ACL: Guide chỉ được gửi vào `commands` và nghe `events`, `status` của Trip mình tham gia; chỉ tài khoản dịch vụ API được gửi vào `events`.
- Event gửi QoS 1; trùng lặp đã có `eventId` xử lý.

### 4.3. Kiểu Event (`packages/shared/src/events.ts`)

```ts
export type AttendanceStatus = 'UNMARKED' | 'PRESENT' | 'ABSENT';
export type EventResult = 'APPLIED' | 'CONFLICT' | 'REJECTED';

export interface AttendanceCommand {
  eventId: string; // UUID do Client sinh (chống trùng)
  roundId: string;
  tripPassengerId: string;
  type: 'ATTENDANCE_MARKED' | 'ASSIGNMENT_CHANGED';
  baseVersion: number; // version Client đang thấy
  newAttendanceStatus?: AttendanceStatus;
  newAssignedTripBusId?: string;
  newActualTripBusId?: string | null;
  isOffline: boolean;
  clientTs: string; // ISO 8601, giờ thao tác thật trên máy
}

export interface AppliedEvent extends AttendanceCommand {
  result: EventResult;
  appliedVersion: number | null; // null nếu không áp dụng
  roundSeq: number; // thứ tự trong Round, Redis cấp
  source: 'MOBILE' | 'SHEETS' | 'SYSTEM';
  createdBy: string;
  serverTs: string;
}
```

### 4.4. Khóa Redis (`packages/shared/src/redis-keys.ts`)

Dùng **hash tag** `{roundId}` để mọi khóa của một Round cùng slot nếu sau này chạy Redis Cluster.

| Khóa                                 | Kiểu             | Nội dung                                                                            |
| ------------------------------------ | ---------------- | ----------------------------------------------------------------------------------- |
| `round:{<roundId>}:state`            | Hash             | field = `tripPassengerId`, value = JSON `{assignedBus, actualBus, status, version}` |
| `round:{<roundId>}:events`           | Stream           | Event đã xử lý, chờ ghi PostgreSQL khi đóng Round                                   |
| `round:{<roundId>}:seq`              | String (counter) | Số thứ tự Event                                                                     |
| `round:{<roundId>}:dedupe:<eventId>` | String + TTL     | Chống xử lý trùng                                                                   |
| `round:{<roundId>}:lock`             | String + TTL     | Khóa khi đóng Round                                                                 |

### 4.5. Script Lua áp dụng một Event (phác thảo)

Một lần gọi, nguyên tử: kiểm tra trùng, so version, cập nhật State, ghi Event. Nhờ vậy nhiều bản API xử lý song song vẫn đúng.

```lua
-- KEYS[1]=state  KEYS[2]=events  KEYS[3]=seq  KEYS[4]=dedupe
-- ARGV[1]=tripPassengerId ARGV[2]=baseVersion ARGV[3]=patchJson ARGV[4]=eventJson ARGV[5]=dedupeTtlSec
if redis.call('SET', KEYS[4], '1', 'NX', 'EX', tonumber(ARGV[5])) == false then
  return {'DUPLICATE'}
end
local raw = redis.call('HGET', KEYS[1], ARGV[1])
if not raw then return {'REJECTED', 'NOT_IN_ROUND'} end
local st = cjson.decode(raw)
local seq = redis.call('INCR', KEYS[3])
if st.version ~= tonumber(ARGV[2]) then
  redis.call('XADD', KEYS[2], '*', 'seq', seq, 'result', 'CONFLICT', 'event', ARGV[4])
  return {'CONFLICT', raw}
end
local patch = cjson.decode(ARGV[3])
for k, v in pairs(patch) do st[k] = v end
st.version = st.version + 1
local newraw = cjson.encode(st)
redis.call('HSET', KEYS[1], ARGV[1], newraw)
redis.call('XADD', KEYS[2], '*', 'seq', seq, 'result', 'APPLIED', 'event', ARGV[4])
return {'APPLIED', newraw}
```

Lưu ý khi cài đặt: giá trị `null` trong JSON qua `cjson` cần xử lý riêng; kiểm tra bằng test (T080).

---

## 5. Cân bằng tải và mở rộng

**Hiện trạng:** thiết kế ban đầu chưa nói tới cân bằng tải. Ở quy mô một tour (vài nghìn thao tác mỗi ngày) **một bản API là đủ**. Phần này giúp bạn thiết kế sẵn để chạy nhiều bản khi cần, và để có thể trình bày với thầy cô. Công việc tương ứng đã thêm vào file kế hoạch: T017 (cấu hình Nginx), T065 (khóa phân tán) và T086 (kiểm thử cân bằng tải).

### 5.1. Cái gì được cân bằng

| Thành phần                  | Cách cân bằng                                               | Điều kiện để chạy nhiều bản                                  |
| --------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------ |
| NestJS API (REST)           | Nginx, thuật toán `least_conn`                              | Không giữ State trong bộ nhớ; JWT không cần sticky session   |
| Xử lý lệnh điểm danh (MQTT) | Shared subscription `$share/api/...`                        | Kiểm tra version bằng Lua nguyên tử trong Redis              |
| MQTT broker                 | EMQX cluster (nhiều node) sau Nginx                         | Chỉ cần khi nhiều Guide kết nối đồng thời; dev dùng một node |
| Redis                       | Một node + AOF; nâng cấp bằng Sentinel hoặc replica nếu cần | Mọi khóa của một Round cùng hash tag                         |
| PostgreSQL                  | Một primary; thêm read replica cho thống kê nếu cần         | Ghi chỉ khi đóng Round nên tải ghi rất thấp                  |
| Apps Script                 | Không cân bằng được                                         | Gom lô và retry (T050, T052)                                 |

### 5.2. Quy tắc để nhiều bản API chạy đúng

1. **Stateless:** không giữ trạng thái điểm danh trong bộ nhớ; mọi State nằm ở Redis.
2. **Lua nguyên tử** cho áp dụng Event (mục 4.5): hai bản API xử lý hai lệnh cùng Passenger vẫn có đúng một lệnh thắng, lệnh kia là `CONFLICT`.
3. **Shared subscription** cho topic `commands` để mỗi lệnh chỉ xử lý một lần.
4. **Đóng Round chỉ một bản chạy:** lấy khóa `round:{<roundId>}:lock` bằng `SET NX PX` trước khi đọc Redis và ghi PostgreSQL; bản không lấy được khóa trả lỗi "đang đóng".
5. **Đồng bộ sang Sheet bằng hàng đợi** (ví dụ BullMQ trên Redis): nhiều bản API cùng nhận việc nhưng mỗi việc chỉ một worker xử lý; giới hạn tốc độ gọi Apps Script theo Trip.
6. **Health check:** `/health/ready` kiểm tra PostgreSQL, Redis, MQTT; Nginx chỉ gửi yêu cầu tới bản sẵn sàng.

### 5.3. `infra/docker-compose.scale.yml`

Chạy cùng file hạ tầng: `docker compose -f infra/docker-compose.yml -f infra/docker-compose.scale.yml up -d --build`

```yaml
services:
  api:
    build: ../apps/api
    env_file: ../.env
    environment:
      DATABASE_URL: postgres://tour:tour@postgres:5432/tour
      REDIS_URL: redis://redis:6379
      MQTT_URL: mqtt://emqx:1883
    depends_on:
      postgres: { condition: service_healthy }
      redis: { condition: service_started }
    deploy:
      replicas: 2
    healthcheck:
      test: ['CMD', 'wget', '-qO-', 'http://localhost:3000/health/ready']
      interval: 10s
      retries: 5

  nginx:
    image: nginx:1.27
    ports: ['80:80']
    volumes: ['./nginx/nginx.conf:/etc/nginx/nginx.conf:ro']
    depends_on: [api, emqx]
```

### 5.4. `infra/nginx/nginx.conf`

```nginx
events {}

http {
  upstream api_servers {
    least_conn;
    server api:3000;            # Docker DNS trả về cả hai bản api
  }

  map $http_upgrade $connection_upgrade {
    default upgrade;
    ''      close;
  }

  server {
    listen 80;

    location /api/ {
      proxy_pass http://api_servers;
      proxy_set_header Host $host;
      proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
      proxy_next_upstream error timeout http_502 http_503;
    }

    # MQTT qua WebSocket cho Mobile và Admin Web
    location /mqtt {
      proxy_pass http://emqx:8083/mqtt;
      proxy_http_version 1.1;
      proxy_set_header Upgrade $http_upgrade;
      proxy_set_header Connection $connection_upgrade;
      proxy_read_timeout 3600s;
    }
  }
}
```

Lưu ý:

- Nginx phân giải tên `api` lúc khởi động; sau khi đổi số bản API cần `nginx -s reload`.
- Mobile dùng MQTT qua WebSocket (`mqtt.js`) nên chỉ cần cổng 80. Nếu sau này dùng thư viện MQTT TCP gốc thì thêm khối `stream {}` cho cổng 1883.
- Khi chạy production cần HTTPS (TLS) ở Nginx, mục `listen 443 ssl`.

---

## 6. Quy ước làm việc _(đề xuất)_

- **Commit:** Conventional Commits (`feat(attendance): ...`). Nhánh `main` luôn chạy được; làm việc trên nhánh `feat/...`.
- **Đặt tên:** bảng và cột `snake_case`; biến và hàm `camelCase`; kiểu và class `PascalCase`; topic và khóa Redis theo mục 4.
- **Migration:** mỗi thay đổi schema là một file migration có thể hoàn tác; không sửa tay CSDL.
- **Kiểm tra dữ liệu vào:** mọi DTO và Event đi qua schema trong `packages/shared`; sai định dạng thì `REJECTED`.
- **Ghi log:** có `requestId` và `eventId` ở mọi dòng log của luồng điểm danh để truy vết.
- **Bảo mật:** không commit `.env`; webhook từ Apps Script phải kiểm tra chữ ký; MQTT bật xác thực và ACL ngay từ GĐ4.

---

## 7. Thứ tự bắt đầu code (2 tuần đầu)

| Thứ tự | Việc                                              | Công việc |
| ------ | ------------------------------------------------- | --------- |
| 1      | Tạo repo, `pnpm-workspace.yaml`, lint, `README`   | T011      |
| 2      | `docker compose up` PostgreSQL, Redis (AOF), EMQX | T012      |
| 3      | Khung NestJS, `config`, `health`, logging         | T013      |
| 4      | Migration 10 bảng, seed Admin và Guide mẫu        | T014      |
| 5      | `auth` (JWT) và `RBAC`                            | T015      |
| 6      | CI: lint, test, build                             | T016      |
| 7      | `nginx` và chạy thử 2 bản API                     | T017      |
| 8      | Khung `admin-web` và màn hình đăng nhập           | T020      |

Sau đó đi tiếp theo GĐ2 của file kế hoạch (danh mục, Trip, nhập thủ công) trước khi làm điểm danh realtime ở GĐ4.
