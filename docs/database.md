# Cơ sở dữ liệu – PostgreSQL

Tài liệu thực hiện cho CSDL của Tour Attendance, dựa trên ERD "PostgreSQL (3NF)" và đã chỉnh theo các quyết định trong `apps/api/src/modules/sheets/README.md` (nhập từ Sheet, Lưu nháp, tự tạo tài khoản Guide). Mục 1 là nhận xét ERD; các mục sau là thiết kế **đã chỉnh** để làm migration, gồm 3 quyết định đã chốt (mục 9): bỏ trưởng xe, không dùng lại hành khách giữa các Trip, khách không tham gia Round vẫn có dữ liệu.

Liên quan: `docs/tour-attendance-project-structure.md` mục 2 (module ↔ bảng), mục 4.4 (khóa Redis); `packages/shared/src/enums.ts`, `events.ts`. Công việc T014.

---

## 1. Nhận xét ERD

### 1.1. Điểm tốt – giữ nguyên

- **Tách danh mục và dữ liệu theo Trip:** `buses` / `trip_buses` – một xe thật dùng lại qua nhiều Trip, mỗi Trip đặt mã xe riêng (`BUS01`).
- **Hai bảng điểm danh đúng vai trò:** `round_attendance` (trạng thái cuối mỗi khách mỗi Round, khóa chính `(round_id, trip_passenger_id)`) và `round_events` (nhật ký từng thao tác). Khớp với thiết kế Redis: State + buffer Event, ghi xuống PostgreSQL khi đóng Round.
- **Có version** (`final_version`, `base_version`, `applied_version`) phục vụ phát hiện xung đột; `event_id` là khóa chính → chống ghi trùng khi Guide gửi lại lệnh offline.
- **Phân biệt xe dự kiến và xe thực tế** (`assigned_trip_bus_id`, `actual_trip_bus_id`) – xử lý được khách lên nhầm xe.
- **Guide theo Xe × Round** (`round_bus_guides`) khớp đúng tab "Phân công" trong Sheet.

### 1.2. Cần sửa

| #   | Mức          | Vấn đề                                                                                                                                                                                     | Sửa                                                                                                                  |
| --- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| 1   | **Phải sửa** | `passengers.passenger_code` là **UNIQUE toàn hệ thống**. Mã `P001` trong Sheet là mã **trong một Trip** – Trip thứ hai cũng có `P001` sẽ vi phạm ràng buộc                                 | Mã nằm ở `trip_passengers` với `UNIQUE (trip_id, passenger_code)`                                                    |
| 2   | **Phải sửa** | Đã chốt **không dùng lại hành khách** giữa các Trip → `passengers` và `trip_passengers` luôn 1–1, bảng `passengers` không còn tác dụng                                                     | **Gộp `passengers` vào `trip_passengers`** (mục 4.7)                                                                 |
| 3   | **Phải sửa** | `trip_passengers` thiếu **xe dự kiến, tham gia, ghi chú** – 3 cột có trong Sheet và màn hình "Xem lại"                                                                                     | Thêm `planned_trip_bus_id`, `is_joining`, `note`                                                                     |
| 4   | **Phải sửa** | `round_attendance` chỉ được ghi khi đóng Round, cho khách đang tham gia → khách **không tham gia Round** (hoặc cả chuyến) **không có dữ liệu**, không phân biệt được "xin nghỉ" với "vắng" | Tạo sẵn dòng cho **mọi khách × mọi Round** khi tạo Trip, thêm trạng thái `EXCUSED` và `excuse_reason` (mục 4.8, 5.3) |
| 5   | **Phải sửa** | `rounds` thiếu **thời gian dự kiến** (cột "Thời gian" trong Sheet); chỉ có `opened_at`, `closed_at` là lúc mở/đóng thật                                                                    | Thêm `scheduled_at`, `note`                                                                                          |
| 6   | **Phải sửa** | `trips` chưa có chỗ lưu **nháp**                                                                                                                                                           | Thêm `draft_data JSONB` (mục 5.1)                                                                                    |
| 7   | **Phải sửa** | Thiếu ràng buộc chống trùng: cùng `round_no` trong một Trip, cùng `bus_code` trong một Trip, cùng xe 2 lần trong một Trip, một Guide 2 xe trong cùng Round                                 | Thêm các `UNIQUE` ở mục 4                                                                                            |
| 8   | Nên sửa      | `trips.sheet_url` là UNIQUE theo **chuỗi URL** – cùng một Sheet có nhiều dạng link (`/edit`, `/edit#gid=0`, `?usp=sharing`) nên ràng buộc vô tác dụng                                      | Lưu thêm `sheet_spreadsheet_id` (UNIQUE), `sheet_url` chỉ để mở                                                      |
| 9   | Nên sửa      | `users` thiếu `phone` và `must_change_password` cho việc tự tạo tài khoản Guide                                                                                                            | Thêm 2 cột (migration riêng, không sửa migration cũ)                                                                 |
| 10  | Nên sửa      | Không có `created_at` / `updated_at` ở các bảng chính – khó truy vết, khó sắp xếp danh sách Trip                                                                                           | Thêm ở `users`, `trips`, `buses`                                                                                     |
| 11  | Nên sửa      | `round_events.created_by` phải **cho phép NULL** – sự kiện từ Sheet hoặc hệ thống không có người dùng                                                                                      | `NULL` khi `source` là `SHEETS` / `SYSTEM`                                                                           |
| 12  | Nên sửa      | `round_events.round_seq` cần `UNIQUE (round_id, round_seq)` để phát lại đúng thứ tự                                                                                                        | Thêm ràng buộc                                                                                                       |
| 13  | Nên sửa      | Không ràng buộc "một Trip chỉ một Round đang mở"                                                                                                                                           | Partial unique index (mục 4.6)                                                                                       |
| 14  | Đã chốt      | `trip_buses.leader_id` (trưởng xe) không có nghiệp vụ, trùng ý nghĩa với Guide theo từng Round                                                                                             | **Bỏ cột**                                                                                                           |
| 15  | Cần lưu ý    | Các khóa ngoại không đảm bảo **cùng một Trip** (ví dụ `round_bus_guides` trỏ Round của Trip A nhưng xe của Trip B)                                                                         | Kiểm tra trong service (bắt buộc); có thể siết thêm bằng khóa ngoại kép (mục 6)                                      |

Với các sửa trên, thiết kế vẫn đạt **3NF**: mỗi dòng `trip_passengers` là một khách của một Trip, mọi cột (mã, họ tên, SĐT, xe dự kiến) phụ thuộc trực tiếp vào khóa; `round_attendance.assigned_trip_bus_id` là xe **của Round đó** (có thể khác xe dự kiến) nên không phải dữ liệu thừa. Ngoại lệ có chủ đích duy nhất là `trips.draft_data` (JSONB) – dữ liệu nháp chưa chuẩn hóa, xóa khi tạo Trip.

---

## 2. Phạm vi

| Làm bây giờ (T014)                                                                                                                                                    | Làm sau                                                                                                          |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `roles`, `users` (đã có, thêm cột), `buses`, `trips`, `trip_buses`, `trip_passengers`, `rounds`, `round_bus_guides`, `round_attendance`, `round_events` – **10 bảng** | `permissions`, `role_permissions` (phân quyền chi tiết – hiện chỉ cần `roles.code` ADMIN/GUIDE), `user_settings` |

---

## 3. Sơ đồ (đã chỉnh)

```mermaid
erDiagram
  roles ||--o{ users : "role_id"
  users ||--o{ trips : "created_by"
  trips ||--o{ trip_buses : ""
  buses ||--o{ trip_buses : ""
  trips ||--o{ trip_passengers : ""
  trip_buses |o--o{ trip_passengers : "planned_trip_bus_id"
  trips ||--o{ rounds : ""
  rounds ||--o{ round_bus_guides : ""
  trip_buses ||--o{ round_bus_guides : ""
  users ||--o{ round_bus_guides : "guide_id"
  rounds ||--o{ round_attendance : ""
  trip_passengers ||--o{ round_attendance : ""
  trip_buses |o--o{ round_attendance : "assigned / actual"
  rounds ||--o{ round_events : ""
  trip_passengers ||--o{ round_events : ""
  users |o--o{ round_events : "created_by"

  trips {
    uuid trip_id PK
    varchar code UK
    varchar name
    date start_date
    date end_date
    trip_status status
    varchar sheet_spreadsheet_id UK
    varchar sheet_url
    jsonb draft_data
    uuid created_by FK
  }
  trip_buses {
    uuid trip_bus_id PK
    uuid trip_id FK
    uuid bus_id FK
    varchar bus_code
  }
  trip_passengers {
    uuid trip_passenger_id PK
    uuid trip_id FK
    varchar passenger_code
    varchar full_name
    varchar phone
    uuid planned_trip_bus_id FK
    boolean is_joining
    varchar note
    int sheet_row
  }
  rounds {
    uuid round_id PK
    uuid trip_id FK
    int round_no
    varchar title
    timestamptz scheduled_at
    round_status status
    timestamptz opened_at
    timestamptz closed_at
  }
  round_attendance {
    uuid round_id PK
    uuid trip_passenger_id PK
    uuid assigned_trip_bus_id FK
    uuid actual_trip_bus_id FK
    attendance_status attendance_status
    varchar excuse_reason
    int final_version
  }
  round_events {
    uuid event_id PK
    uuid round_id FK
    uuid trip_passenger_id FK
    int round_seq
    event_type event_type
    event_result result
  }
```

---

## 4. Chi tiết từng bảng

Quy ước: `snake_case`; khóa chính UUID dùng `gen_random_uuid()` (extension `pgcrypto`, đã bật trong migration đầu); thời gian dùng `TIMESTAMPTZ`; chuỗi trống lưu `NULL`.

### 4.0. Kiểu ENUM

Giá trị **trùng với `packages/shared/src/enums.ts`** để API, Redis, Mobile dùng chung.

| Kiểu                | Giá trị                                                   | Ghi chú                                                           |
| ------------------- | --------------------------------------------------------- | ----------------------------------------------------------------- |
| `trip_status`       | `DRAFT`, `READY`, `IN_PROGRESS`, `COMPLETED`, `CANCELLED` | **Mới** – thêm `TripStatus` vào `enums.ts`                        |
| `round_status`      | `DRAFT`, `OPENED`, `CLOSED`                               | `DRAFT` = chưa mở                                                 |
| `attendance_status` | `UNMARKED`, `PRESENT`, `ABSENT`, `EXCUSED`                | **Thêm `EXCUSED`** – không tham gia Round, có báo trước (mục 4.8) |
| `event_type`        | `ATTENDANCE_MARKED`, `ASSIGNMENT_CHANGED`                 | Trùng `AttendanceCommand.type`                                    |
| `event_source`      | `MOBILE`, `SHEETS`, `SYSTEM`                              | Thêm `WEB` nếu Admin điểm danh hộ trên web                        |
| `event_result`      | `APPLIED`, `CONFLICT`, `REJECTED`, `DUPLICATE`            |                                                                   |

> Dùng ENUM của PostgreSQL: thêm giá trị được (`ALTER TYPE ... ADD VALUE`), nhưng **không xóa/đổi tên được** – chọn kỹ trước khi chạy migration.

### 4.1. `roles` (đã có)

| Cột       | Kiểu          | Ràng buộc                           |
| --------- | ------------- | ----------------------------------- |
| `role_id` | `SMALLINT`    | PK, `GENERATED ALWAYS AS IDENTITY`  |
| `code`    | `VARCHAR(20)` | NOT NULL, UNIQUE – `ADMIN`, `GUIDE` |

### 4.2. `users` (đã có – thêm cột)

| Cột                    | Kiểu           | Ràng buộc                                   | Ghi chú                               |
| ---------------------- | -------------- | ------------------------------------------- | ------------------------------------- |
| `user_id`              | `UUID`         | PK                                          |                                       |
| `email`                | `VARCHAR(255)` | NOT NULL, UNIQUE                            | Lưu chữ thường                        |
| `password_hash`        | `VARCHAR(255)` | NOT NULL                                    | scrypt `salt:hash`                    |
| `full_name`            | `VARCHAR(100)` | NOT NULL                                    |                                       |
| `role_id`              | `SMALLINT`     | NOT NULL, FK → `roles` `ON DELETE RESTRICT` |                                       |
| `is_active`            | `BOOLEAN`      | NOT NULL DEFAULT `TRUE`                     |                                       |
| `phone`                | `VARCHAR(20)`  | NULL                                        | **Mới** – lấy từ tab `Guide`          |
| `must_change_password` | `BOOLEAN`      | NOT NULL DEFAULT `FALSE`                    | **Mới** – `TRUE` khi tài khoản tự tạo |
| `created_at`           | `TIMESTAMPTZ`  | NOT NULL DEFAULT `now()`                    | **Mới**                               |

### 4.3. `buses` – danh mục xe

| Cột            | Kiểu           | Ràng buộc                        | Ghi chú                                                                                |
| -------------- | -------------- | -------------------------------- | -------------------------------------------------------------------------------------- |
| `bus_id`       | `UUID`         | PK                               |                                                                                        |
| `plate_number` | `VARCHAR(20)`  | NOT NULL, UNIQUE                 | Chuẩn hóa: viết hoa, bỏ khoảng trắng, dấu chấm, gạch ngang (`29B-123.45` → `29B12345`) |
| `capacity`     | `INT`          | NOT NULL, `CHECK (capacity > 0)` |                                                                                        |
| `image_url`    | `VARCHAR(500)` | NULL                             |                                                                                        |
| `created_at`   | `TIMESTAMPTZ`  | NOT NULL DEFAULT `now()`         |                                                                                        |

Bảng danh mục duy nhất được dùng lại giữa các Trip (xe là tài sản thật). Khi tạo Trip: tìm xe theo `plate_number`, chưa có thì tạo; sức chứa trong Sheet khác thì cập nhật. **Biển số trở thành bắt buộc trong Sheet** (mục 8).

### 4.4. `trips`

| Cột                    | Kiểu           | Ràng buộc                                   | Ghi chú                                                                         |
| ---------------------- | -------------- | ------------------------------------------- | ------------------------------------------------------------------------------- |
| `trip_id`              | `UUID`         | PK                                          |                                                                                 |
| `code`                 | `VARCHAR(30)`  | UNIQUE; NULL chỉ khi `DRAFT`                | `CHECK (status = 'DRAFT' OR code IS NOT NULL)` – chống tạo trùng khi bấm 2 lần  |
| `name`                 | `VARCHAR(150)` | NOT NULL                                    |                                                                                 |
| `start_date`           | `DATE`         | NULL khi `DRAFT`, NOT NULL khi khác         | `CHECK (status = 'DRAFT' OR (start_date IS NOT NULL AND end_date IS NOT NULL))` |
| `end_date`             | `DATE`         | như trên                                    | `CHECK (end_date >= start_date)`                                                |
| `status`               | `trip_status`  | NOT NULL DEFAULT `'DRAFT'`                  |                                                                                 |
| `sheet_spreadsheet_id` | `VARCHAR(100)` | NULL, UNIQUE                                | **Mới** (vấn đề #8)                                                             |
| `sheet_url`            | `VARCHAR(500)` | NULL                                        | Bỏ UNIQUE                                                                       |
| `draft_data`           | `JSONB`        | NULL                                        | **Mới** – toàn bộ dữ liệu wizard khi `DRAFT`; `NULL` khi đã tạo                 |
| `created_by`           | `UUID`         | NOT NULL, FK → `users` `ON DELETE RESTRICT` |                                                                                 |
| `created_at`           | `TIMESTAMPTZ`  | NOT NULL DEFAULT `now()`                    |                                                                                 |
| `updated_at`           | `TIMESTAMPTZ`  | NOT NULL DEFAULT `now()`                    | Cập nhật trong service (hoặc `@UpdateDateColumn`)                               |

Nháp có thể chưa có mã Trip nên `code` được `NULL` khi `DRAFT`. PostgreSQL cho phép nhiều dòng `NULL` trong cột UNIQUE, nên nhiều nháp chưa có mã không xung đột nhau; khi đã nhập mã thì mã vẫn phải duy nhất, kể cả giữa nháp và Trip thật.

### 4.5. `trip_buses` – xe trong Trip

| Cột           | Kiểu           | Ràng buộc                                   | Ghi chú                 |
| ------------- | -------------- | ------------------------------------------- | ----------------------- |
| `trip_bus_id` | `UUID`         | PK                                          |                         |
| `trip_id`     | `UUID`         | NOT NULL, FK → `trips` `ON DELETE CASCADE`  |                         |
| `bus_id`      | `UUID`         | NOT NULL, FK → `buses` `ON DELETE RESTRICT` |                         |
| `bus_code`    | `VARCHAR(10)`  | NOT NULL                                    | `BUS01` – mã trong Trip |
| `note`        | `VARCHAR(255)` | NULL                                        | Cột "Ghi chú" tab `Xe`  |

Ràng buộc: `UNIQUE (trip_id, bus_code)`, `UNIQUE (trip_id, bus_id)`, `UNIQUE (trip_bus_id, trip_id)` (dùng cho khóa ngoại kép – mục 6). **Bỏ `leader_id`** (vấn đề #14).

### 4.6. `rounds`

| Cột            | Kiểu           | Ràng buộc                                  | Ghi chú                                               |
| -------------- | -------------- | ------------------------------------------ | ----------------------------------------------------- |
| `round_id`     | `UUID`         | PK                                         |                                                       |
| `trip_id`      | `UUID`         | NOT NULL, FK → `trips` `ON DELETE CASCADE` |                                                       |
| `round_no`     | `INT`          | NOT NULL, `CHECK (round_no > 0)`           | Cột "Thứ tự"                                          |
| `title`        | `VARCHAR(100)` | NOT NULL                                   | Cột "Tên"                                             |
| `scheduled_at` | `TIMESTAMPTZ`  | NOT NULL                                   | **Mới** – cột "Thời gian"                             |
| `note`         | `VARCHAR(255)` | NULL                                       | **Mới**                                               |
| `status`       | `round_status` | NOT NULL DEFAULT `'DRAFT'`                 |                                                       |
| `opened_at`    | `TIMESTAMPTZ`  | NULL                                       | Lúc mở thật                                           |
| `closed_at`    | `TIMESTAMPTZ`  | NULL                                       | `CHECK (closed_at IS NULL OR closed_at >= opened_at)` |

Ràng buộc: `UNIQUE (trip_id, round_no)`, `UNIQUE (round_id, trip_id)`; **chỉ một Round đang mở mỗi Trip**:

```sql
CREATE UNIQUE INDEX "UQ_rounds_one_opened_per_trip" ON rounds (trip_id) WHERE status = 'OPENED';
```

### 4.7. `trip_passengers` – khách trong Trip (gộp `passengers`)

Đã chốt **không dùng lại hành khách** giữa các Trip: mỗi lần tạo Trip, mỗi dòng tab `Hành khách` là một khách mới. Vì vậy bảng `passengers` trong ERD (luôn 1–1 với `trip_passengers`) được **gộp vào đây** – bớt một bảng, bớt một phép JOIN ở mọi truy vấn điểm danh.

| Cột                   | Kiểu           | Ràng buộc                                    | Ghi chú                                                       |
| --------------------- | -------------- | -------------------------------------------- | ------------------------------------------------------------- |
| `trip_passenger_id`   | `UUID`         | PK                                           | Dùng làm field trong Redis Hash `round:{id}:state`            |
| `trip_id`             | `UUID`         | NOT NULL, FK → `trips` `ON DELETE CASCADE`   |                                                               |
| `passenger_code`      | `VARCHAR(20)`  | NOT NULL                                     | `P001` – mã trong Trip                                        |
| `full_name`           | `VARCHAR(100)` | NOT NULL                                     | Chuyển từ `passengers`                                        |
| `phone`               | `VARCHAR(20)`  | NULL                                         | Chuyển từ `passengers`; 10 số, đã chuẩn hóa                   |
| `planned_trip_bus_id` | `UUID`         | NULL, FK → `trip_buses` `ON DELETE SET NULL` | **Mới** – "Xe dự kiến"                                        |
| `is_joining`          | `BOOLEAN`      | NOT NULL DEFAULT `TRUE`                      | **Mới** – "Tham gia" (cả chuyến)                              |
| `note`                | `VARCHAR(255)` | NULL                                         | **Mới** – "Ghi chú" (ăn chay, say xe…)                        |
| `sheet_row`           | `INT`          | NULL                                         | **Mới** – dòng trên Sheet, để ghi kết quả ngược lại đúng dòng |
| `created_at`          | `TIMESTAMPTZ`  | NOT NULL DEFAULT `now()`                     |                                                               |

Ràng buộc: `UNIQUE (trip_id, passenger_code)`, `UNIQUE (trip_passenger_id, trip_id)`.

> Muốn làm "khách quen" sau này: thêm lại bảng `passengers` và cột `trip_passengers.passenger_id` (nullable) bằng một migration mới, không ảnh hưởng dữ liệu cũ.

### 4.8. `round_attendance` – điểm danh của mỗi khách trong mỗi Round

**Mọi khách × mọi Round đều có một dòng**, kể cả khách không tham gia (vấn đề #4). Dòng được tạo sẵn khi tạo Trip, cập nhật khi đóng Round.

| Cột                    | Kiểu                | Ràng buộc                                      | Ghi chú                                                 |
| ---------------------- | ------------------- | ---------------------------------------------- | ------------------------------------------------------- |
| `round_id`             | `UUID`              | PK, FK → `rounds` `ON DELETE CASCADE`          |                                                         |
| `trip_passenger_id`    | `UUID`              | PK, FK → `trip_passengers` `ON DELETE CASCADE` |                                                         |
| `assigned_trip_bus_id` | `UUID`              | NULL, FK → `trip_buses`                        | Xe được xếp **trong Round này**; NULL chỉ khi `EXCUSED` |
| `actual_trip_bus_id`   | `UUID`              | NULL, FK → `trip_buses`                        | Xe thực tế lên (khác xe xếp = đi nhầm xe)               |
| `attendance_status`    | `attendance_status` | NOT NULL DEFAULT `'UNMARKED'`                  |                                                         |
| `excuse_reason`        | `VARCHAR(255)`      | NULL                                           | **Mới** – lý do không tham gia                          |
| `final_version`        | `INT`               | NOT NULL DEFAULT `0`                           | Version cuối trong Redis                                |
| `updated_by`           | `UUID`              | NULL, FK → `users` `ON DELETE SET NULL`        | NULL nếu chưa ai điểm danh                              |
| `updated_at`           | `TIMESTAMPTZ`       | NULL                                           | Lúc thay đổi cuối                                       |

Ràng buộc: `CHECK (attendance_status = 'EXCUSED' OR assigned_trip_bus_id IS NOT NULL)`.

**Bốn trạng thái:**

| Trạng thái | Nghĩa                                                                   | Ai đặt                                                                                    |
| ---------- | ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `UNMARKED` | Chưa điểm danh                                                          | Mặc định                                                                                  |
| `PRESENT`  | Có mặt                                                                  | Guide                                                                                     |
| `ABSENT`   | Vắng **không báo trước**                                                | Guide                                                                                     |
| `EXCUSED`  | **Không tham gia Round, có báo trước** (xin nghỉ, đi riêng, hủy chuyến) | Tự động khi tạo Trip (từ Sheet), Admin trước khi mở Round, hoặc Guide trong lúc điểm danh |

`EXCUSED` được đặt từ các nguồn:

1. `trip_passengers.is_joining = FALSE` (cột "Tham gia" = FALSE) → `EXCUSED` ở **mọi Round**, `excuse_reason` = "Không tham gia chuyến" + ghi chú.
2. Cột **tùy chọn** "Không tham gia Round" trong tab `Hành khách`, ví dụ `2, 3` → `EXCUSED` ở Round 2 và 3 (mục 8).
3. Admin đánh dấu trên web khi Round **chưa mở** – sửa thẳng dòng trong bảng này.
4. Guide đánh dấu trong lúc điểm danh – một Event `ATTENDANCE_MARKED` với `new_attendance_status = EXCUSED`.

**Cách tính số liệu** (trang theo dõi, tab "Tổng hợp" trong Sheet):

```text
Cần điểm danh   = Tổng − EXCUSED
Hoàn thành (%)  = (PRESENT + ABSENT) / Cần điểm danh
Có mặt (%)      = PRESENT / Cần điểm danh
```

Khách `EXCUSED` vẫn hiện trên app Guide (mờ, nhãn "Không tham gia") để Guide biết vì sao thiếu người, nhưng không tính vào "chưa điểm danh".

Quy mô: 60 khách × 3 Round = 180 dòng; giới hạn tối đa 2.000 khách × 30 Round = 60.000 dòng/Trip – vẫn nhỏ với PostgreSQL.

### 4.9. `round_bus_guides` – Guide theo Xe × Round

| Cột           | Kiểu   | Ràng buộc                                   |
| ------------- | ------ | ------------------------------------------- |
| `round_id`    | `UUID` | PK, FK → `rounds` `ON DELETE CASCADE`       |
| `trip_bus_id` | `UUID` | PK, FK → `trip_buses` `ON DELETE CASCADE`   |
| `guide_id`    | `UUID` | NOT NULL, FK → `users` `ON DELETE RESTRICT` |

Ràng buộc: `UNIQUE (round_id, guide_id)` – một Guide không phụ trách 2 xe trong cùng Round (trùng kiểm tra `ASSIGNMENT_GUIDE_CONFLICT`). Ô "chưa có Guide" thì **không có dòng**.

### 4.10. `round_events` – nhật ký thao tác

| Cột                        | Kiểu                | Ràng buộc                                            | Ghi chú                                                    |
| -------------------------- | ------------------- | ---------------------------------------------------- | ---------------------------------------------------------- |
| `event_id`                 | `UUID`              | PK                                                   | Do client sinh (`AttendanceCommand.eventId`) – chống trùng |
| `round_id`                 | `UUID`              | NOT NULL, FK → `rounds` `ON DELETE CASCADE`          |                                                            |
| `trip_passenger_id`        | `UUID`              | NOT NULL, FK → `trip_passengers` `ON DELETE CASCADE` |                                                            |
| `round_seq`                | `INT`               | NOT NULL                                             | Redis `INCR round:{id}:seq`                                |
| `event_type`               | `event_type`        | NOT NULL                                             |                                                            |
| `source`                   | `event_source`      | NOT NULL                                             |                                                            |
| `base_version`             | `INT`               | NOT NULL                                             | Version client đang thấy                                   |
| `applied_version`          | `INT`               | NULL                                                 | NULL nếu không áp dụng                                     |
| `result`                   | `event_result`      | NOT NULL                                             |                                                            |
| `new_attendance_status`    | `attendance_status` | NULL                                                 | Chỉ với `ATTENDANCE_MARKED` (có thể là `EXCUSED`)          |
| `excuse_reason`            | `VARCHAR(255)`      | NULL                                                 | Lý do khi đánh dấu `EXCUSED`                               |
| `new_assigned_trip_bus_id` | `UUID`              | NULL, FK → `trip_buses`                              | Chỉ với `ASSIGNMENT_CHANGED`                               |
| `new_actual_trip_bus_id`   | `UUID`              | NULL, FK → `trip_buses`                              |                                                            |
| `is_offline`               | `BOOLEAN`           | NOT NULL DEFAULT `FALSE`                             |                                                            |
| `created_by`               | `UUID`              | NULL, FK → `users` `ON DELETE SET NULL`              | NULL khi `source` ≠ `MOBILE` (vấn đề #11)                  |
| `client_ts`                | `TIMESTAMPTZ`       | NOT NULL                                             | Giờ trên máy Guide                                         |
| `server_ts`                | `TIMESTAMPTZ`       | NOT NULL                                             | Giờ server ghi nhận                                        |

Ràng buộc: `UNIQUE (round_id, round_seq)`; `CHECK ((event_type = 'ATTENDANCE_MARKED') = (new_attendance_status IS NOT NULL))`.

---

## 5. Luồng dữ liệu

### 5.1. Lưu nháp (`status = DRAFT`)

- Ghi **một dòng `trips`** với `name`, `code` (có thể NULL), ngày (chỉ khi hợp lệ), `sheet_url`, `draft_data` = toàn bộ `CreateTripRequest`. `sheet_spreadsheet_id` (UNIQUE) để `NULL` cho tới khi tạo Trip – một Sheet có thể có nhiều nháp.
- **Không** ghi `buses`, `trip_buses`, `trip_passengers`, `rounds`, `round_bus_guides`, `round_attendance`, **không** tạo tài khoản. Nháp bị bỏ thì xóa đúng một dòng.

### 5.2. Tạo Trip (`READY`) – ánh xạ Sheet → bảng, trong MỘT transaction

| Bước | Tab Sheet    | Ghi vào                                                                                                                                           |
| ---- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | –            | `trips` (hoặc cập nhật nháp: `status = READY`, `draft_data = NULL`)                                                                               |
| 2    | `Guide`      | `users`: email chưa có → tạo `GUIDE`, `must_change_password = TRUE`; đang khóa → mở lại                                                           |
| 3    | `Xe`         | `buses` (tìm/tạo theo biển số) → `trip_buses` (`bus_code`, `note`)                                                                                |
| 4    | `Hành khách` | `trip_passengers` (`passenger_code`, `full_name`, `phone`, `planned_trip_bus_id`, `is_joining`, `note`, `sheet_row`)                              |
| 5    | `Round`      | `rounds` (`round_no`, `title`, `scheduled_at`, `note`, `status = DRAFT`)                                                                          |
| 6    | `Phân công`  | `round_bus_guides` (bỏ ô trống)                                                                                                                   |
| 7    | –            | `round_attendance`: **mỗi khách × mỗi Round một dòng** – `UNMARKED` với `assigned_trip_bus_id = planned_trip_bus_id`, hoặc `EXCUSED` theo mục 4.8 |

Lỗi ở bất kỳ bước nào → rollback toàn bộ. Ghi nhiều dòng dùng `INSERT ... VALUES (...), (...)` theo lô, hoặc `INSERT ... SELECT` cho bước 7:

```sql
INSERT INTO round_attendance (round_id, trip_passenger_id, assigned_trip_bus_id, attendance_status, excuse_reason)
SELECT r.round_id, tp.trip_passenger_id, tp.planned_trip_bus_id,
       CASE WHEN tp.is_joining THEN 'UNMARKED' ELSE 'EXCUSED' END::attendance_status,
       CASE WHEN tp.is_joining THEN NULL ELSE 'Không tham gia chuyến' END
FROM rounds r JOIN trip_passengers tp ON tp.trip_id = r.trip_id
WHERE r.trip_id = $1;
-- sau đó UPDATE các ô "Không tham gia Round" thành EXCUSED
```

### 5.3. Mở Round

Đọc PostgreSQL **một lần** để nạp Redis (`round:{id}:state`): **toàn bộ** dòng `round_attendance` của Round (gồm cả `EXCUSED`), mỗi khách:

- `status` = giá trị đang có trong dòng (`UNMARKED` hoặc `EXCUSED` đặt sẵn);
- `assigned_trip_bus_id` = xe cuối cùng của khách ở **Round trước** (nếu Round trước đã đổi xe cho khách), ngược lại giữ nguyên giá trị trong dòng;
- `version = 0`.

Cập nhật `rounds.status = OPENED`, `opened_at = now()`. Trip chuyển `READY → IN_PROGRESS` ở Round đầu tiên. Từ đây `round_attendance` của Round này **chỉ được sửa qua Redis** (Admin không sửa thẳng bảng nữa).

### 5.4. Đóng Round (module `backup`)

Trong một transaction:

1. `UPDATE round_attendance` từ Redis Hash (dòng đã có sẵn nên là cập nhật, không phải chèn mới): `attendance_status`, `assigned_trip_bus_id`, `actual_trip_bus_id`, `excuse_reason`, `final_version`, `updated_by`, `updated_at`.
2. `INSERT` toàn bộ `round_events` từ Redis Stream, `ON CONFLICT (event_id) DO NOTHING`.
3. `rounds.status = CLOSED`, `closed_at = now()`; Round cuối đóng → Trip `COMPLETED`.

Khách còn `UNMARKED` khi đóng Round giữ nguyên `UNMARKED` – báo cáo hiện là "không được điểm danh", khác với `ABSENT`.

### 5.5. Xóa

| Đối tượng         | Quy tắc                                                                                                 |
| ----------------- | ------------------------------------------------------------------------------------------------------- |
| Trip `DRAFT`      | Xóa được (chỉ có 1 dòng)                                                                                |
| Trip khác `DRAFT` | **Không xóa** – chuyển `CANCELLED` (giữ lịch sử điểm danh). `ON DELETE CASCADE` chỉ để dọn dữ liệu test |
| `buses`, `users`  | `RESTRICT` khi còn được tham chiếu; người dùng thì khóa (`is_active = FALSE`) thay vì xóa               |

---

## 6. Ràng buộc "cùng một Trip"

Khóa ngoại thường không chặn được: `round_bus_guides` (Round của Trip A, xe của Trip B), `round_attendance` (Round của Trip A, khách của Trip B), `trip_passengers.planned_trip_bus_id` trỏ xe của Trip khác.

- **Bắt buộc:** service kiểm tra trước khi ghi (dữ liệu đều được tạo cùng lúc từ một `CreateTripRequest` nên dễ đảm bảo).
- **Tùy chọn – siết ở CSDL:** thêm cột `trip_id` vào bảng con và dùng khóa ngoại kép, ví dụ:

```sql
ALTER TABLE round_bus_guides ADD COLUMN trip_id UUID NOT NULL;
ALTER TABLE round_bus_guides
  ADD FOREIGN KEY (round_id, trip_id)    REFERENCES rounds (round_id, trip_id),
  ADD FOREIGN KEY (trip_bus_id, trip_id) REFERENCES trip_buses (trip_bus_id, trip_id);
```

Cách này thêm một cột lặp lại nhưng PostgreSQL tự chặn mọi dữ liệu lệch Trip. Đồ án có thể chỉ làm kiểm tra ở service và nêu cách này như hướng tăng cường.

---

## 7. Chỉ mục

Khóa chính và UNIQUE đã có chỉ mục tự động; khóa ngoại thì PostgreSQL **không** tự tạo chỉ mục – phải tạo tay (trừ khi cột là cột đầu của một PK/UNIQUE sẵn có):

| Chỉ mục                                                           | Phục vụ                                             |
| ----------------------------------------------------------------- | --------------------------------------------------- |
| `trips (status, start_date DESC)`                                 | Danh sách Trip, lọc theo trạng thái                 |
| `trips (created_by)`                                              |                                                     |
| `trip_buses (bus_id)`                                             | Lịch sử một xe                                      |
| `trip_passengers (planned_trip_bus_id)`                           | Danh sách khách theo xe                             |
| `round_bus_guides (guide_id)`                                     | **Guide đăng nhập → các Trip/Round mình phụ trách** |
| `round_attendance (round_id, attendance_status)`                  | Thống kê có mặt / vắng / không tham gia             |
| `round_attendance (assigned_trip_bus_id)`, `(actual_trip_bus_id)` | Thống kê theo xe, đi nhầm xe                        |
| `round_attendance (trip_passenger_id)`                            | Lịch sử một khách qua các Round                     |
| `round_events (round_id, trip_passenger_id, round_seq)`           | Lịch sử một khách trong Round                       |
| `round_events (created_by)`                                       |                                                     |

---

## 8. Thay đổi cần làm ở chỗ khác

| Nơi                                         | Thay đổi                                                                                                                                                                                                                    |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/shared/src/enums.ts`              | `AttendanceStatus` thêm `'EXCUSED'`; thêm `TripStatus = 'DRAFT' \| 'READY' \| 'IN_PROGRESS' \| 'COMPLETED' \| 'CANCELLED'`, `EventType`                                                                                     |
| `packages/shared/src/events.ts`             | `AttendanceCommand` thêm `excuseReason?: string`                                                                                                                                                                            |
| Redis State (`round-state`)                 | `PassengerState.status` nhận thêm `EXCUSED`; có `excuseReason`                                                                                                                                                              |
| Mobile                                      | Khách `EXCUSED` hiện mờ, nhãn "Không tham gia", không tính vào "chưa điểm danh"; Guide có thao tác "Đánh dấu không tham gia" (bắt buộc nhập lý do)                                                                          |
| `modules/sheets/sheet-parser.ts`            | Cột **tùy chọn** "Không tham gia Round" ở tab `Hành khách` (ví dụ `2, 3` hoặc `Round 2`) → danh sách `excusedRounds`                                                                                                        |
| `modules/sheets/sheet-validator.ts`         | `BUS_PLATE_EMPTY`, `BUS_PLATE_DUPLICATE` (biển số là khóa tìm xe); `EXCUSED_ROUND_UNKNOWN` (số Round không có trong tab `Round`); kiểm tra độ dài theo kiểu cột (mã khách ≤ 20, mã xe ≤ 10, tên Round ≤ 100, ghi chú ≤ 255) |
| `packages/shared/src/sheet-import.ts`       | `SheetPassenger.excusedRounds: number[]`                                                                                                                                                                                    |
| Admin Web – trang 3 "Xem lại"               | Cột "Không tham gia Round" trong bảng hành khách (chọn nhiều Round)                                                                                                                                                         |
| `modules/sheets/README.md` mục 4            | Cột "Biển số" bắt buộc; thêm cột tùy chọn "Không tham gia Round"                                                                                                                                                            |
| `docs/tour-attendance-project-structure.md` | "Migration 14 bảng" → 10 bảng (phân quyền chi tiết làm sau)                                                                                                                                                                 |

---

## 9. Quyết định đã chốt

| Câu hỏi                                                         | Quyết định | Hệ quả                                                                                            |
| --------------------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------- |
| Có "trưởng xe" cả chuyến (`trip_buses.leader_id`)?              | **Không**  | Bỏ cột; Guide phụ trách theo từng Round qua `round_bus_guides`                                    |
| Dùng lại hành khách giữa các Trip?                              | **Không**  | Gộp `passengers` vào `trip_passengers` (10 bảng thay vì 11)                                       |
| Khách không tham gia (cả chuyến hoặc một Round) có lưu dữ liệu? | **Có**     | `round_attendance` tạo sẵn cho mọi khách × mọi Round; thêm trạng thái `EXCUSED` + `excuse_reason` |

---

## 10. Kế hoạch migration

Không sửa migration đã chạy (`1730930000000-CreateRolesAndUsers`). Thêm các file mới theo thứ tự:

| Thứ tự | File                              | Nội dung                                                          |
| ------ | --------------------------------- | ----------------------------------------------------------------- |
| 1      | `…-AlterUsersAddPhoneAndFlags.ts` | `users.phone`, `must_change_password`, `created_at`               |
| 2      | `…-CreateEnums.ts`                | 6 kiểu ENUM ở mục 4.0 (`attendance_status` có `EXCUSED`)          |
| 3      | `…-CreateBuses.ts`                | `buses`                                                           |
| 4      | `…-CreateTrips.ts`                | `trips`, `trip_buses`, `trip_passengers` + ràng buộc, chỉ mục     |
| 5      | `…-CreateRounds.ts`               | `rounds`, `round_bus_guides` + partial index                      |
| 6      | `…-CreateAttendance.ts`           | `round_attendance` (có `excuse_reason`), `round_events` + chỉ mục |

Kèm theo: entity TypeORM trong `apps/api/src/database/entities/` (mỗi bảng một file, đăng ký trong `entities/index.ts`), seed Admin + Guide mẫu (`scripts/reset-db.mjs` cập nhật theo bảng mới), và test migration chạy lên/xuống (`migration:run` rồi `migration:revert`) trên database trống.

**Trạng thái: đã làm.** File thật: `apps/api/src/database/migrations/1731100000000-…` tới `1731100000500-…`, danh sách thứ tự trong `migrations/index.ts` (dùng chung cho app, lệnh `migration:run`/`revert` và integration test). Đã chạy thử lên hết → lùi hết → lên lại trên PostgreSQL 16. `scripts/reset-db.mjs` nay xóa cả kiểu ENUM rồi dựng lại bằng chính các migration (cần `pnpm --filter @tour/api build` trước). Ghi dữ liệu theo mục 5.2: `apps/api/src/modules/trips/README.md`.
