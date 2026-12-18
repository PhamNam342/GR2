# Module `trips` – Lưu nháp và tạo Trip

Nhận dữ liệu wizard (đã đọc từ Google Sheet ở `modules/sheets`, Admin sửa ở bước 3) và ghi vào PostgreSQL theo `docs/database.md`.

Liên quan:

- Đọc và kiểm tra Sheet: `modules/sheets/README.md` (mục 4 mẫu Sheet, mục 7 lỗi, mục 8–9 nháp và tài khoản Guide).
- Thiết kế bảng: `docs/database.md` (mục 4 các bảng, mục 5 luồng dữ liệu).

---

## 1. API

Tất cả cần Admin (`JwtAuthGuard` + `@Roles('ADMIN')`). Body là `CreateTripRequest` (`packages/shared/src/sheet-import.ts`), kết quả là `CreateTripResponse`.

| Endpoint                      | Mô tả                                                                                                                                                                                 | Thành công |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| `GET /api/trips`              | Danh sách Trip cho trang Trips. Query `status` (`DRAFT`/`READY`/`IN_PROGRESS`/`COMPLETED`/`CANCELLED`), `q` (tên, mã). Trả `TripListResponse` gồm `items` và `counts` theo trạng thái | `200`      |
| `POST /api/trips`             | `status: 'DRAFT'` → lưu nháp; `status: 'READY'` → tạo Trip. Header `Idempotency-Key` tùy chọn                                                                                         | `201`      |
| `POST /api/trips/:id/sheet`   | Trip nhập thủ công: tạo lại Google Sheet khi lần đầu lỗi. Đã có Sheet thì trả link cũ                                                                                                 | `200`      |
| `GET /api/trips/:id/draft`    | Lấy dữ liệu nháp để mở lại ở bước 3                                                                                                                                                   | `200`      |
| `PUT /api/trips/:id/draft`    | Ghi đè nháp                                                                                                                                                                           | `200`      |
| `POST /api/trips/:id/publish` | Nháp → `READY`. Body trống thì dùng dữ liệu nháp đã lưu; có body thì dùng body                                                                                                        | `201`      |
| `DELETE /api/trips/:id`       | Chỉ xóa được nháp                                                                                                                                                                     | `204`      |

Ví dụ kết quả tạo Trip:

```json
{
  "tripId": "6f1c…",
  "status": "READY",
  "code": "HL-T10",
  "counts": {
    "passengers": 10,
    "buses": 3,
    "rounds": 3,
    "assignments": 9,
    "attendanceRows": 30,
    "excused": 6
  },
  "createdGuides": [
    {
      "email": "vo.khanh@tour.vn",
      "fullName": "Võ Khánh",
      "temporaryPassword": "7eqrsP6bHJRZ"
    }
  ],
  "reactivatedGuides": ["le.lan@tour.vn"]
}
```

### Mã lỗi

| HTTP  | `code`                     | Khi nào                                                                                              |
| ----- | -------------------------- | ---------------------------------------------------------------------------------------------------- |
| `400` | `TRIP_BODY_INVALID`        | Body sai hình dạng (thiếu trường, sai kiểu, quá số dòng). Có `details: [{ path, message }]`          |
| `422` | `TRIP_INVALID`             | Còn lỗi nghiệp vụ. Có `issues: SheetIssue[]` – cùng định dạng bước đọc Sheet, Admin Web hiển thị lại |
| `404` | –                          | Không có Trip (hoặc id không phải UUID)                                                              |
| `409` | `TRIP_NOT_DRAFT`           | Sửa / publish / xóa một Trip không còn là nháp                                                       |
| `409` | `TRIP_REQUEST_IN_PROGRESS` | Cùng `Idempotency-Key` đang được xử lý                                                               |
| `409` | `TRIP_NOT_READY`           | `POST /api/trips/:id/sheet` cho một Trip còn là nháp                                                 |

---

## 2. Lưu nháp (`DRAFT`)

- Chỉ cần **tên Trip**. Dữ liệu còn lỗi (trùng mã khách, thiếu xe…) vẫn lưu được – nháp để làm dở.
- Ghi **một dòng `trips`**: `name`, `code` (nếu có, vẫn phải không trùng), ngày (chỉ khi hợp lệ và đúng thứ tự), `sheet_url`, `draft_data` = toàn bộ body.
- **Không** ghi `sheet_spreadsheet_id` (cột UNIQUE) để một Sheet có thể có nhiều nháp; chỉ ghi khi tạo Trip.
- **Không** ghi bảng nào khác, **không** tạo tài khoản. Xóa nháp = xóa một dòng.

## 3. Tạo Trip (`READY`) – một transaction

```text
validateForCreate(body)                       ← kiểm tra lại TOÀN BỘ, không tin kết quả preview
  ├─ validateTripInfo: tên, mã, ngày, link Sheet
  ├─ validateSheet (dùng lại của module sheets)
  └─ thêm: danh sách trống, không ai tham gia, Round thiếu giờ, khách tham gia chưa có xe
       │ lỗi → 422, chưa mở transaction
BEGIN
  1. Khóa nháp (publish), kiểm tra trùng mã Trip / trùng Sheet
  2. SELECT … FOR UPDATE tài khoản theo email Guide → applyGuideAccounts (email Admin → lỗi)
       │ lỗi → 422, ROLLBACK
  3. users: tạo Guide mới (mật khẩu ngẫu nhiên, gửi email sau khi commit) / mở lại tài khoản bị khóa
  4. trips (INSERT, hoặc UPDATE nháp: status READY, draft_data NULL)
  5. buses: INSERT … ON CONFLICT (plate_number) DO UPDATE capacity  →  trip_buses
  6. trip_passengers
  7. rounds (status DRAFT)
  8. round_bus_guides (ô trống không có dòng)
  9. round_attendance: INSERT … SELECT mọi khách × mọi Round, rồi UPDATE các ô "Không tham gia Round"
COMMIT
```

### `round_attendance` được tạo sẵn

| Khách                                    | `attendance_status` | `excuse_reason`                              |
| ---------------------------------------- | ------------------- | -------------------------------------------- |
| Tham gia                                 | `UNMARKED`          | –                                            |
| `Tham gia = FALSE`                       | `EXCUSED` mọi Round | `Không tham gia chuyến – <ghi chú>`          |
| Có số Round ở cột "Không tham gia Round" | `EXCUSED` Round đó  | `Báo trước không tham gia Round này (Sheet)` |

`assigned_trip_bus_id` = xe dự kiến (khách không tham gia thì có thể trống – ràng buộc `CHK_round_attendance_bus_required` chỉ cho phép trống khi `EXCUSED`).

### Ghi nhiều dòng

- Id sinh ở ứng dụng (`randomUUID()`) nên không cần `RETURNING` từng dòng.
- `INSERT` theo lô 500 dòng (`insertChunks`); `buses` và `round_attendance` dùng `unnest(...)` / `INSERT … SELECT` – một câu lệnh.
- Trip tối đa 2.000 khách × 30 Round (giới hạn của module sheets). Body JSON giới hạn `API_JSON_LIMIT` (mặc định `2mb`, đặt trong `app.setup.ts`; mặc định của Express chỉ 100 KB).

---

## 4. Chống tạo trùng – `Idempotency-Key`

Admin Web sinh UUID khi mở wizard và gửi kèm mọi lần bấm "Lưu nháp" / "Tạo Trip".

| Khóa Redis                    | Giá trị                                  | TTL      |
| ----------------------------- | ---------------------------------------- | -------- |
| `trip:create:{adminId}:<key>` | `PENDING` trong lúc xử lý                | 120 giây |
|                               | JSON kết quả (**không** có mật khẩu tạm) | 24 giờ   |

- Gửi lại khi đã xong → trả kết quả cũ với `replayed: true`, `createdGuides: []`. Admin Web báo "Trip đã được tạo từ lần bấm trước".
- Gửi lại khi đang xử lý → `409 TRIP_REQUEST_IN_PROGRESS`.
- Request lỗi (422…) → xóa khóa, sửa xong gửi lại cùng key được.
- Không có header → không kiểm tra (vẫn còn `UNIQUE (code)` chặn trùng mã Trip). Hai request song song cùng mã: một bên vi phạm UNIQUE → trả `422 TRIP_CODE_DUPLICATE`.

## 4b. Trip nhập thủ công – hệ thống tự tạo Google Sheet

Admin Web bước 2b ("Nhập thủ công") gửi cùng `CreateTripRequest` như luồng Sheet nhưng `trip.sheetUrl = null`. Server kiểm tra lại y hệt (`validateForCreate`) rồi:

1. Tạo Trip trong transaction (mục 3).
2. **Sau khi commit**, `TripSheetService.provision` đọc lại dữ liệu đã lưu, dựng 5 tab (`sheet-writer.ts` → `buildTripSheetTabs`, đúng định dạng parser đọc được) rồi tạo Sheet theo **một trong hai cách** (ưu tiên cách 1 nếu đã cấu hình):
   - **Cách 1 – Apps Script** (`APPS_SCRIPT_WEBAPP_URL` + `APPS_SCRIPT_SECRET`): `AppsScriptClient` POST dữ liệu, ký HMAC-SHA256, tới Web app chạy bằng Gmail của bạn. Sheet nằm trong Drive của Gmail đó, chia sẻ cho Admin và service account. Dùng khi **không có Google Workspace**. Triển khai: [`apps-script/create-trip-sheet/README.md`](../../../../../apps-script/create-trip-sheet/README.md).
   - **Cách 2 – Service account + Shared Drive** (`GOOGLE_SHEETS_FOLDER_ID`): Drive `files.create` trong thư mục Shared Drive, rồi Sheets `batchUpdate` + `values:batchUpdate`, chia quyền cho Admin.
   - lưu `trips.sheet_url`, `trips.sheet_spreadsheet_id`.
3. Kết quả nằm ở `response.sheet`:

| `sheet.status`   | Ý nghĩa                                                                         |
| ---------------- | ------------------------------------------------------------------------------- |
| `CREATED`        | Có `url`. Admin Web hiện nút "Mở Sheet"                                         |
| `FAILED`         | Google từ chối / lỗi mạng. **Trip vẫn được tạo**, Admin bấm "Thử lại tạo Sheet" |
| `NOT_CONFIGURED` | Chưa đặt `GOOGLE_SA_EMAIL` / `GOOGLE_SA_PRIVATE_KEY`                            |

Tạo Sheet nằm ngoài transaction vì gọi Google chậm và có thể lỗi – không để lỗi Google làm mất Trip. Publish một nháp nhập thủ công cũng đi qua bước này.

### Cấu hình

- **Không có Google Workspace** (Gmail cá nhân, mail trường dùng Microsoft 365): làm theo [`apps-script/create-trip-sheet/README.md`](../../../../../apps-script/create-trip-sheet/README.md) rồi đặt `APPS_SCRIPT_WEBAPP_URL`, `APPS_SCRIPT_SECRET`.
- **Có Google Workspace**: bật Google Drive API + Sheets API, tạo Shared Drive, thêm service account làm _Người quản lý nội dung_, đặt `GOOGLE_SHEETS_FOLDER_ID`. Scope khi ghi: `spreadsheets` + `drive.file`.

Service account không có dung lượng Drive riêng nên **không** tự tạo file trong My Drive được (lỗi quota 403) – đó là lý do cần một trong hai cách trên.

---

## 5. Tài khoản Guide

- Email chưa có → tạo `GUIDE`, họ tên + SĐT từ Sheet, mật khẩu 12 ký tự (`crypto.randomInt`, có hoa / thường / số, bỏ ký tự dễ nhầm `0 O 1 l I`). Lưu dạng băm scrypt; **không bắt buộc đổi** – Guide tự đổi trong app nếu muốn.
- Mật khẩu được **gửi email** cho từng Guide sau khi transaction commit (xem `modules/mail`). Response và Admin Web **không** chứa mật khẩu, chỉ có `emailSent`; gửi lỗi thì Admin dùng "Gửi mật khẩu mới" ở trang Tài khoản.
- Đã có và đang hoạt động → dùng lại, không ghi đè họ tên. Đang bị khóa → mở lại (`reactivatedGuides`).
- Email là Admin → `422 GUIDE_EMAIL_IS_ADMIN`.

---

## 6. Cấu trúc code

```text
src/database/
├─ entities/                 # 10 entity + ENTITIES (index.ts)
└─ migrations/               # 1731100000000…500 + MIGRATIONS (index.ts) – dùng chung app, CLI, test
src/app.setup.ts             # trust proxy, giới hạn body JSON, tiền tố /api (main.ts + test)
src/modules/trips/
├─ README.md
├─ trips.module.ts           # TypeOrmModule.forFeature(...) – BẮT BUỘC vì DatabaseModule dùng autoLoadEntities
├─ trips.controller.ts
├─ trips.service.ts          # transaction, Idempotency-Key, tài khoản Guide, ghi 8 bảng, danh sách Trip
├─ trip-sheet.service.ts     # tạo Google Sheet cho Trip nhập thủ công (sau commit): Apps Script hoặc service account
├─ create-trip.schema.ts     # zod: hình dạng body + chuẩn hóa chuỗi giống parser
├─ trip-validation.ts        # validateTripInfo, validateForCreate, toTripColumns, toIsoDate – hàm thuần
├─ (mật khẩu ngẫu nhiên: common/utils/generated-password.util.ts)
├─ trip.exceptions.ts        # 400 / 422 / 409 có mã
├─ __fixtures__/create-trip-request.ts   # body mẫu dựng từ Sheet mẫu
└─ trip-validation.spec.ts
test/
├─ trips.int-spec.ts         # HTTP + PostgreSQL + Redis thật
└─ helpers/postgres.ts, trips-app.ts
```

> Lưu ý `forFeature`: thiếu nó, `manager.insert(Trip, …)` báo `TypeError: this.subQuery is not a function` (TypeORM không có metadata của entity). Test helper cũng dùng `autoLoadEntities: true` giống production để bắt lỗi này.

---

## 7. Chạy test

Từ thư mục gốc repo.

### 7.1. Unit test (không cần database)

```bash
pnpm --filter @tour/api test src/modules/trips
```

### 7.2. Integration test (PostgreSQL + Redis thật)

Cần một database **tên kết thúc bằng `_test`** – helper **xóa sạch schema** rồi chạy toàn bộ migration trước khi test.

```bash
# Tạo database test một lần. Volume Postgres mới của docker compose tự tạo sẵn tour_test
# (infra/postgres/init.sql); volume cũ thì tạo tay:
docker compose -f infra/docker-compose.yml exec postgres createdb -U tour tour_test

# docker compose map Postgres ra cổng 5433 của máy
PG_TEST_URL=postgres://tour:tour@localhost:5433/tour_test \
  pnpm --filter @tour/api test:int test/trips.int-spec.ts

# Mặc định (không đặt PG_TEST_URL): postgres://tour:tour@localhost:5432/tour_test, Redis redis://localhost:6379/15
pnpm --filter @tour/api test:int test/trips.int-spec.ts

# Postgres / Redis ở máy khác
PG_TEST_URL=postgres://user:pass@host:5432/tour_test REDIS_URL_TEST=redis://:matkhau@host:6379/15 \
  pnpm --filter @tour/api test:int test/trips.int-spec.ts
```

Không kết nối được PostgreSQL thì file test **tự bỏ qua** và in cảnh báo (các int test khác vẫn chạy). Trên CI (`CI=true`) thì báo lỗi thay vì bỏ qua.

Các tình huống được kiểm tra (15 test):

- 401 / 403 / 400 sai định dạng.
- Nháp: lưu được khi còn lỗi, chỉ một dòng `trips`, không tạo tài khoản; mở lại, sửa, xóa.
- Tạo Trip mẫu: đủ các bảng, `round_attendance` 30 dòng, thống kê theo Round (Round 1: 1 EXCUSED, Round 2: 3, Round 3: 2), lý do EXCUSED, biển số đã chuẩn hóa, phân công đúng Guide.
- Guide mới: mật khẩu chỉ lưu băm, nhận qua email, đăng nhập được ngay.
- Còn lỗi → 422 và **không ghi gì** (kể cả tài khoản, xe).
- Trùng mã Trip / trùng Sheet; xe dùng lại theo biển số và cập nhật sức chứa.
- `Idempotency-Key`: gửi lại trả kết quả cũ; lỗi thì gửi lại được.
- Trip 2.000 khách (body > 100 KB).
- Publish nháp; publish lần 2 / xóa Trip đã tạo → 409; 404.

### 7.3. Migration

```bash
pnpm migration:run      # chạy các migration chưa chạy (đọc .env: Database_IP, Database_Database…)
pnpm migration:revert   # hoàn tác MỘT migration gần nhất – gọi nhiều lần để lùi tiếp
```

Database đang chạy app cũ (chỉ có `roles`, `users`) chạy `migration:run` sẽ thêm 6 migration mới; dữ liệu `users` giữ nguyên (cột mới có giá trị mặc định).
