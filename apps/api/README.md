# 🚀 Backend API – Real-time Tour Coordinator (@tour/api)

Ứng dụng Backend được xây dựng bằng **NestJS**, đóng vai trò là **Coordinator duy nhất** của toàn bộ hệ thống điểm danh thời gian thực: tiếp nhận mọi thao tác điểm danh, kiểm tra tính hợp lệ, chống xử lý trùng lặp (Idempotency), giải quyết xung đột (Conflict resolution) và điều phối trạng thái giữa Redis, PostgreSQL, MQTT Broker và Google Sheets.

---

## 1. Trách nhiệm & Chức năng chính

Theo kiến trúc phân tầng Hot Path / Cold Path:

- **Cold Path (PostgreSQL 14 bảng):** Quản lý tài khoản, phân quyền RBAC (Admin / Guide), danh mục xe, danh mục hành khách, kế hoạch chuyến đi (`trips`), mở round (`rounds`).
- **Hot Path (Redis + Lua Script):** Khi Round đang mở, **hoàn toàn không truy cập PostgreSQL**. Toàn bộ thao tác điểm danh xử lý trên Redis với độ trễ thấp (< 10ms) qua Script Lua nguyên tử.
- **Event Bus (MQTT & Shared Subscription):** Nhận lệnh qua `$share/api/tour/+/round/+/commands` (MQTT 5), phân tải đều giữa các bản API server mà không xử lý trùng lặp.
- **Đóng Round & Backup:** Lấy khóa phân tán Redis (`round:{roundId}:lock`), đọc dữ liệu từ Redis và ghi theo lô (batch) vào PostgreSQL (`round_attendance`, `round_events`) trong **một Transaction duy nhất**.
- **Đồng bộ Google Sheets:** Tiếp nhận webhook từ Google Apps Script và đẩy thay đổi ngược lại Google Sheet qua hàng đợi BullMQ có giới hạn tốc độ.

---

## 2. Các luồng xử lý cốt lõi (Core Workflows)

### 📌 Luồng 1: Mở Round (Cold Path ➔ Hot Path)

```
[Admin Web] --(POST /api/rounds/:id/open)--> [NestJS rounds module]
                                                    │
                                         1. Đọc dữ liệu từ PostgreSQL
                                            (Danh sách hành khách tham gia xe)
                                                    │
                                         2. Nạp vào Redis Hash:
                                            round:{<roundId>}:state
                                                    │
                                         3. Khởi tạo Redis Counter:
                                            round:{<roundId>}:seq = 0
                                                    │
                                         4. Publish MQTT:
                                            tour/<tripId>/round/<roundId>/status
                                            Payload: { event: "ROUND_OPENED" }
```

### ⚡ Luồng 2: Điểm danh thời gian thực (Hot Path - Xử lý qua Lua Script)

```
[Mobile Guide] --(Publish MQTT QoS 1)--> Topic: tour/<tripId>/round/<roundId>/commands
                                                            │
                                         Lắng nghe qua Shared Subscription:
                                         $share/api/tour/+/round/+/commands
                                                            │
                                              [NestJS Attendance Coordinator]
                                                            │
                                              1. Validate schema (Zod)
                                              2. Gọi Lua Script nguyên tử trên Redis:
                                                 - SET NX EX round:{roundId}:dedupe:<eventId>
                                                 - So khớp: baseVersion == currentVersion?
                                                 - IF TRUE: Tăng version + 1, ghi Redis Hash,
                                                            XADD round:{roundId}:events, trả về APPLIED.
                                                 - IF FALSE: XADD round:{roundId}:events (CONFLICT),
                                                            trả về CONFLICT + state hiện tại.
                                                            │
                                              3. Publish kết quả tới mọi Client:
                                                 Topic: tour/<tripId>/round/<roundId>/events
                                                 Payload: AppliedEvent
```

### 💾 Luồng 3: Đóng Round & Lưu trữ vĩnh viễn (Hot Path ➔ Cold Path)

```
[Admin Web] --(POST /api/rounds/:id/close)--> [NestJS backup module]
                                                    │
                                         1. Lấy Distributed Lock Redis:
                                            round:{<roundId>}:lock (TTL: 30s)
                                            (Bản API khác gọi đóng cùng lúc sẽ nhận 409 Conflict)
                                                    │
                                         2. Đọc toàn bộ Redis Hash: round:{<roundId>}:state
                                            Đọc toàn bộ Redis Stream: round:{<roundId>}:events
                                                    │
                                         3. Mở PostgreSQL Transaction:
                                            - UPDATE rounds SET status = 'CLOSED', closed_at = NOW()
                                            - BATCH INSERT INTO round_attendance (hàng nghìn dòng)
                                            - BATCH INSERT INTO round_events (lịch sử audit)
                                            - COMMIT TRANSACTION
                                            (Nếu có lỗi: ROLLBACK, giữ nguyên Redis để thử lại)
                                                    │
                                         4. Xóa khóa Lock, thông báo đóng Round qua MQTT status.
```

---

## 3. Cấu trúc thư mục & Mô tả các Module

```text
apps/api/src/
├── main.ts                    # Khởi động app, tiền tố '/api', enable CORS
├── app.module.ts              # Root Module, import ConfigModule và 13 modules con
├── config/                    # Đọc và kiểm tra biến môi trường .env
├── common/                    # Guards (JWT, RBAC), Filters, Interceptors, Decorators
├── database/                  # Kết nối TypeORM / Prisma, migrations/, seeds/
└── modules/
    ├── auth/                  # Đăng nhập, JWT token, Refresh token, phân quyền Admin/Guide
    ├── users/                 # Quản lý tài khoản người dùng, đổi mật khẩu, user_settings
    ├── catalog/               # Quản lý danh mục dùng chung: xe (buses), hành khách (passengers)
    ├── trips/                 # Tạo chuyến đi, gán danh sách xe, danh sách hành khách tham gia
    ├── rounds/                # Quản lý các chặng (Rounds) của chuyến đi, mở Round
    ├── attendance/            # Coordinator: Nhận lệnh điểm danh từ MQTT, xác thực, gọi Lua
    ├── round-state/           # Redis Service: Quản lý Hash, Stream, thực thi script Lua nguyên tử
    ├── realtime/              # MQTT Service: Kết nối EMQX broker, đăng ký shared subscription, publish
    ├── sheets/                # Nhận webhook từ Apps Script, hàng đợi đồng bộ 2 chiều (BullMQ)
    ├── backup/                # Đóng Round: lấy distributed lock, batch insert vào PostgreSQL
    ├── stats/                 # View và truy vấn thống kê tiến độ từng xe, đi nhầm xe
    ├── notifications/         # Gửi thông báo Conflict, đi nhầm xe, trạng thái Round
    └── health/                # Endpoint /health/live và /health/ready cho Nginx & Docker
```

---

## 4. Hướng dẫn chạy và Kiểm thử

```bash
# 1. Chạy hạ tầng CSDL, Redis, MQTT
pnpm dev:infra

# 2. Chạy API ở chế độ phát triển (hot-reload)
pnpm --filter @tour/api dev

# 3. Kiểm tra sức khỏe API
curl http://localhost:3000/api/health/live
curl http://localhost:3000/api/health/ready

# 4. Kiểm tra kiểu dữ liệu TypeScript
pnpm --filter @tour/api typecheck
```

### Chạy test

```bash
# Unit test – không cần Redis/PostgreSQL (CI chạy lệnh này)
pnpm --filter @tour/api test

# Integration test – cần Redis (mặc định redis://localhost:6379/15, xóa sạch DB 15 mỗi test)
pnpm --filter @tour/shared build
docker compose -f infra/docker-compose.yml up -d redis
pnpm --filter @tour/api test:int

# Cả hai
pnpm --filter @tour/api test:all
```

Chi tiết từng nhóm test: `src/modules/auth/README.md` mục 11 (thu hồi token) và `src/common/rate-limit/README.md` mục 13 (rate limit).

---

## 5. Quản lý Cơ sở dữ liệu & Migrations (TypeORM)

Dự án áp dụng cơ chế **TypeORM Migrations** để quản lý phiên bản schema, lưu vết lịch sử thay đổi và hỗ trợ rollback an toàn (không sửa tay trực tiếp trên CSDL).

### 🔹 Các lệnh thao tác Migration & Kiểm tra Database

```bash
# 1. Kiểm tra kết nối CSDL và danh sách các bảng hiện có
node scripts/check-db.mjs
# (hoặc từ thư mục apps/api: node ../../scripts/check-db.mjs)

# 2. Chạy tất cả các file migration mới chưa áp dụng (UP)
pnpm migration:run
# (hoặc trong thư mục apps/api: pnpm run migration:run)

# 3. Hoàn tác (Rollback) migration gần nhất (DOWN)
pnpm migration:revert
# (hoặc trong thư mục apps/api: pnpm run migration:revert)

# 4. Reset toàn bộ database (xóa bảng + kiểu ENUM), chạy lại toàn bộ migration, seed Admin/Guide
#    Script dùng migration đã build nên phải build API trước
pnpm --filter @tour/api build && node scripts/reset-db.mjs
```

### 🔹 Quy trình tạo và áp dụng một Migration mới

Khi bạn thêm bảng mới (ví dụ: `buses`, `trips`, `rounds`...) hoặc thêm/sửa cột:

1. **Tạo Entity mới** trong thư mục [`src/database/entities/`](file:///Users/pham.quang.nam/GR2_TourAttendance/apps/api/src/database/entities/).
2. **Tạo file Migration mới** trong thư mục [`src/database/migrations/`](file:///Users/pham.quang.nam/GR2_TourAttendance/apps/api/src/database/migrations/) (đặt tên theo chuẩn: `<timestamp>-<TenMoTa>.ts`):
   ```typescript
   import { MigrationInterface, QueryRunner } from 'typeorm';

   export class CreateBusesTable1730940000000 implements MigrationInterface {
     name = 'CreateBusesTable1730940000000';

     public async up(queryRunner: QueryRunner): Promise<void> {
       await queryRunner.query(`
         CREATE TABLE "buses" (
           "bus_id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
           "plate_number" VARCHAR(20) NOT NULL UNIQUE,
           "seat_capacity" SMALLINT NOT NULL DEFAULT 29
         );
       `);
     }

     public async down(queryRunner: QueryRunner): Promise<void> {
       await queryRunner.query(`DROP TABLE IF EXISTS "buses";`);
     }
   }
   ```
3. **Đăng ký Migration** vào mảng `migrations: [...]` tại [`src/database/data-source.ts`](file:///Users/pham.quang.nam/GR2_TourAttendance/apps/api/src/database/data-source.ts) và [`src/database/database.module.ts`](file:///Users/pham.quang.nam/GR2_TourAttendance/apps/api/src/database/database.module.ts).
4. **Chạy Migration để áp dụng vào database**:
   ```bash
   pnpm migration:run
   ```
   Hệ thống sẽ thực thi hàm `up()` trong một database transaction an toàn và tự động ghi nhận phiên bản mới vào bảng `migrations`.
