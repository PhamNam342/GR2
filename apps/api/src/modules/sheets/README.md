# Module `sheets` – Đọc Google Sheet để tạo Trip

Tài liệu này mô tả luồng **nhập Trip từ Google Sheet**: dán link → hệ thống tự đọc → kiểm tra → xem lại → lưu nháp hoặc tạo Trip. **Giai đoạn 1 (đọc Sheet) đã cài đặt và có test** – xem mục 12 (Trạng thái) và mục 13 (Chạy thử). Giai đoạn 2 (lưu nháp, tạo Trip) chưa làm.

Liên quan: `docs/tour-attendance-project-structure.md` mục 2 (module `sheets`, `trips`), mục 4.1 (REST); `apps-script/README.md` (đồng bộ hai chiều – **giai đoạn sau**, không thuộc tài liệu này); thiết kế màn hình "Admin / Tạo Trip / 2a Xác nhận Sheet" và "3 Xem lại". Công việc T030–T032.

---

## 1. Phạm vi

| Giai đoạn         | Nội dung                                                                                         | Tài liệu                |
| ----------------- | ------------------------------------------------------------------------------------------------ | ----------------------- |
| **1 – làm trước** | Đọc dữ liệu từ Sheet, chuẩn hóa, kiểm tra, trả về cho màn hình xem trước. **Không ghi database** | mục 2–7                 |
| 2                 | Lưu nháp (`DRAFT`) và tạo Trip vào PostgreSQL, tự tạo tài khoản Guide                            | mục 8–9                 |
| 3                 | Đồng bộ hai chiều khi Trip đang chạy (webhook `onEdit`, đẩy điểm danh về Sheet)                  | `apps-script/README.md` |

Nguyên tắc: **đọc Sheet không bao giờ ghi database**. Chỉ hai nút "Lưu nháp" và "Tạo Trip" mới ghi.

---

## 2. Luồng tổng thể

```text
Bước 1  Thông tin Trip (tên, mã, ngày) + dán link Sheet
          │  bấm "Đọc dữ liệu từ Sheet"
          ▼
        POST /api/trips/sheet-preview { sheetUrl }            ← chỉ đọc
          │  server: lấy spreadsheetId → gọi Google Sheets API → chuẩn hóa → kiểm tra
          │  trả về: dữ liệu 5 tab + danh sách LỖI / CẢNH BÁO
          ▼
Bước 2a Xác nhận Sheet (chỉ xem)
          │  có LỖI      → khóa "Tiếp tục"; Admin sửa trên Sheet rồi bấm "Đọc lại"
          │  chỉ CẢNH BÁO → "Tiếp tục"
          ▼
Bước 3  Xem lại và tạo (sửa được: tham gia, xe dự kiến, Guide từng xe × Round)
          │  dữ liệu vẫn chỉ nằm trong trình duyệt
          ├─ "Lưu nháp"  → POST /api/trips  { status: 'DRAFT', ... }   ← cho phép còn lỗi
          └─ "Tạo Trip"  → POST /api/trips  { status: 'READY', ... }   ← kiểm tra lại, 0 lỗi mới lưu
                              tạo tài khoản Guide mới (nếu có) trong cùng transaction
          ▼
        Trang chi tiết Trip
```

```mermaid
sequenceDiagram
  participant W as Admin Web
  participant A as API (sheets)
  participant G as Google Sheets API
  W->>A: POST /trips/sheet-preview { sheetUrl }
  A->>A: tách spreadsheetId, kiểm tra domain
  A->>G: GET metadata (tên file, tên các tab)
  A->>G: GET values:batchGet (5 tab, 1 request)
  G-->>A: mảng giá trị từng tab
  A->>A: map cột theo tiêu đề → chuẩn hóa → kiểm tra
  A-->>W: { sheet, data, issues, summary }
  Note over W: Bước 2a hiển thị, Bước 3 cho sửa
  W->>A: POST /trips { status, ... }
  A->>A: kiểm tra lại toàn bộ (không tin dữ liệu client)
  A-->>W: { tripId }
```

---

## 3. Service account là gì, vì sao dùng

Google Sheet mặc định là **riêng tư**: chỉ người được chia sẻ mới xem được. Server của mình không phải là "một người" nên cần một danh tính để Google cho phép đọc.

**Service account** là một "tài khoản Google dành cho máy chủ". Nó có email riêng dạng `tour-reader@ten-project.iam.gserviceaccount.com` và một file khóa bí mật (JSON). Cách dùng giống hệt chia sẻ cho đồng nghiệp:

1. Admin mở Sheet → **Chia sẻ** → nhập email service account → quyền **Người xem**.
2. Server dùng file khóa để xin Google một token có hạn ngắn, rồi gọi Google Sheets API đọc dữ liệu.

```text
Server ──(ký JWT bằng private key)──► Google OAuth ──► access token (1 giờ)
Server ──(Bearer token)──► sheets.googleapis.com/v4/spreadsheets/{id}/values:batchGet
```

### So sánh các cách đọc Sheet

| Cách                                           | Cấu hình                      | Sheet có phải công khai?                          | Ghi chú                                                                                                |
| ---------------------------------------------- | ----------------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| **Service account + Sheets API** (chọn)        | Tạo một lần trên Google Cloud | **Không** – chỉ chia sẻ cho email service account | Đọc nhiều tab trong 1 request, có mã lỗi rõ ràng                                                       |
| Link công khai, tải CSV (`/export?format=csv`) | Không cần                     | **Có** – ai có link cũng xem được                 | Lộ SĐT hành khách; mỗi tab 1 request; không phân biệt được "sai link" và "chưa chia sẻ"                |
| Apps Script gửi dữ liệu sang API               | Cài script vào từng Sheet     | Không                                             | Admin phải bấm menu trong Sheet, không phải dán link trên web; hợp với đồng bộ hai chiều (giai đoạn 3) |

### Thiết lập (một lần)

1. Vào [Google Cloud Console](https://console.cloud.google.com/) → tạo project (ví dụ `tour-attendance`).
2. **APIs & Services → Library** → bật **Google Sheets API**.
3. **IAM & Admin → Service Accounts** → **Create service account** (tên `tour-sheet-reader`, không cần gán role).
4. Mở service account vừa tạo → **Keys → Add key → Create new key → JSON** → tải file về.
5. Lấy `client_email` và `private_key` trong file JSON đưa vào `.env` (mục 3.1). **Không commit file JSON.**

### 3.1. Biến môi trường

| Biến                     | Ví dụ                                                                 | Ghi chú                                                              |
| ------------------------ | --------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `GOOGLE_SA_EMAIL`        | `tour-sheet-reader@tour-attendance.iam.gserviceaccount.com`           | Cũng hiển thị cho Admin ở bước 1: "Chia sẻ Sheet cho email này"      |
| `GOOGLE_SA_PRIVATE_KEY`  | `"-----BEGIN PRIVATE KEY-----\nMIIE...\n-----END PRIVATE KEY-----\n"` | Đặt trong dấu nháy kép, giữ nguyên `\n`; code đổi `\\n` → xuống dòng |
| `SHEETS_READ_TIMEOUT_MS` | `10000`                                                               | Quá thời gian thì báo lỗi "Google phản hồi chậm"                     |

Không dùng thư viện Google: `GoogleSheetsClient` tự ký JWT RS256 bằng `node:crypto`, đổi lấy access token tại `https://oauth2.googleapis.com/token` (token sống 1 giờ, được dùng lại), rồi gọi REST bằng `fetch`. Scope chỉ đọc: `https://www.googleapis.com/auth/spreadsheets.readonly`.

`GOOGLE_SA_PRIVATE_KEY` chấp nhận cả dạng một dòng có `\n` lẫn dạng nhiều dòng; `GOOGLE_SA_EMAIL` có hoặc không có dấu nháy đều được.

---

## 4. Mẫu Google Sheet

Một Sheet cho một Trip, gồm **5 tab** với tên cố định. Dòng 1 là tiêu đề; server **tìm cột theo tiêu đề**, không theo vị trí, nên Admin đổi thứ tự cột hay thêm cột phụ vẫn được. Tiêu đề so sánh không phân biệt hoa thường và khoảng trắng thừa. Nên tạo sẵn một Sheet mẫu để Admin "Tạo bản sao".

### Tab `Hành khách`

| Mã   | Họ tên        | Số điện thoại | Xe dự kiến | Ghi chú | Tham gia | Không tham gia Round |
| ---- | ------------- | ------------- | ---------- | ------- | -------- | -------------------- |
| P001 | Nguyễn Văn An | 0901 234 567  | BUS01      |         | TRUE     |                      |
| P006 | Đinh Thu Lan  | 0906 789 012  | BUS01      |         | TRUE     | 2                    |
| P008 | Ngô Bảo Châu  | 0908 901 234  | BUS02      |         | TRUE     | Round 2, 3           |
| P010 | Bùi Thị Hương | 0810 123 456  | BUS03      | Báo hủy | FALSE    |                      |

- `Mã`: duy nhất trong Trip, tối đa 20 ký tự. `Họ tên` tối đa 100, `Ghi chú` tối đa 255.
- `Xe dự kiến`: phải có trong tab `Xe`. Khách **tham gia** mà chưa có xe: cảnh báo `PASSENGER_BUS_EMPTY` khi đọc (sửa được ở bước 3), nhưng là **lỗi** khi bấm "Tạo Trip" – điểm danh cần biết khách thuộc xe nào.
- `Tham gia`: ô checkbox của Sheet (TRUE/FALSE); cũng chấp nhận `x`, `có`, `1` / để trống, `không`, `0`. Trống = TRUE. FALSE → khách được ghi `EXCUSED` ở **mọi Round** (docs/database.md mục 4.8).
- `Không tham gia Round` (**tùy chọn**, có thể không có cột): thứ tự các Round khách báo trước không đi, ví dụ `2, 3`, `Round 2; Round 3`, `R2 và R3`. Khi tạo Trip → `EXCUSED` ở các Round đó. Số Round không tồn tại → lỗi `PASSENGER_EXCUSED_ROUND_UNKNOWN`; chữ không hiểu được → cảnh báo `PASSENGER_EXCUSED_INVALID` (bỏ qua phần đó).

### Tab `Xe`

| Mã xe | Biển số    | Sức chứa | Ghi chú | Tài xế       | SĐT tài xế   |
| ----- | ---------- | -------- | ------- | ------------ | ------------ |
| BUS01 | 29B-123.45 | 45       |         | Phạm Văn Tài | 0912 345 678 |
| BUS03 | 30A-345.67 | 29       |         |              |              |

- `Mã xe` (≤ 10 ký tự) duy nhất trong Trip.
- `Biển số` **bắt buộc** (`BUS_PLATE_EMPTY`): là khóa tìm xe trong danh mục `buses`, dùng lại giữa các Trip. So sánh sau khi viết hoa, bỏ khoảng trắng / dấu chấm / gạch ngang, nên `29B-123.45` và `29b 12345` là cùng một xe (trùng trong Sheet → `BUS_PLATE_DUPLICATE`).
- `Sức chứa` **bắt buộc**, số nguyên dương (`BUS_CAPACITY_EMPTY`). Xe đã có trong danh mục thì sức chứa được cập nhật theo Sheet mới nhất.
- `Tài xế`, `SĐT tài xế` **tùy chọn** (Sheet cũ không có hai cột này vẫn đọc được; cũng nhận tên cột `Lái xe`, `SĐT lái xe`). Lưu theo xe **trong Trip này** (`trip_buses.driver_name`, `driver_phone`) vì mỗi chuyến có thể đổi tài xế. SĐT chuẩn hóa như SĐT khách; sai định dạng → cảnh báo `BUS_DRIVER_PHONE_INVALID` và bỏ SĐT. Tên tối đa 100 ký tự.

### Tab `Round`

| Thứ tự | Tên             | Thời gian        | Ghi chú |
| ------ | --------------- | ---------------- | ------- |
| 1      | Đón khách       | 20/10/2026 06:30 |         |
| 2      | Nghỉ giữa đường | 20/10/2026 10:15 |         |
| 3      | Trả khách       | 22/10/2026 17:45 |         |

`Thời gian` theo định dạng `dd/MM/yyyy HH:mm`, giờ Việt Nam.

### Tab `Guide` – danh sách Guide của Trip

| Email             | Họ tên    | Số điện thoại |
| ----------------- | --------- | ------------- |
| tran.minh@tour.vn | Trần Minh | 0911 111 111  |
| le.lan@tour.vn    | Lê Lan    | 0922 222 222  |

**Email là khóa** để khớp với tài khoản trong hệ thống. Email chưa có tài khoản → hệ thống **tự tạo tài khoản Guide** khi bấm "Tạo Trip" (mục 9).

### Tab `Phân công` – Guide theo Xe × Round

Dạng **bảng ma trận**, giống màn hình bước 3: mỗi dòng một xe, mỗi cột một Round (tiêu đề cột = `Thứ tự` hoặc `Tên` của Round), ô ghi **email** Guide.

| Xe    | 1                 | 2                 | 3                |
| ----- | ----------------- | ----------------- | ---------------- |
| BUS01 | tran.minh@tour.vn | nguyen.ha@tour.vn | vo.khanh@tour.vn |
| BUS02 | le.lan@tour.vn    | le.lan@tour.vn    | do.quan@tour.vn  |

Mẹo cho Admin: tạo **Data validation → Dropdown from a range** trỏ vào cột Email của tab `Guide` để chọn thay vì gõ tay, tránh sai chính tả.

---

## 5. Đọc dữ liệu (`GoogleSheetsClient`)

1. **Tách `spreadsheetId`** từ link bằng regex `/spreadsheets/d/([a-zA-Z0-9-_]+)`. Chỉ chấp nhận host `docs.google.com`; link khác trả lỗi ngay (tránh dùng server đi gọi URL tùy ý).
2. **Lấy metadata**: `GET /v4/spreadsheets/{id}?fields=properties.title,sheets.properties.title` → tên file, danh sách tab. Thiếu tab bắt buộc → lỗi `SHEET_TAB_MISSING`.
3. **Đọc 5 tab trong một request**: `GET /v4/spreadsheets/{id}/values:batchGet?ranges=Hành khách&ranges=Xe&...&valueRenderOption=FORMATTED_VALUE`.
   - Dùng `FORMATTED_VALUE` (chuỗi như người dùng thấy) để **giữ số 0 đầu SĐT** và đọc ngày đúng như hiển thị. Nếu lấy giá trị thô, `0901234567` gõ dạng số sẽ thành `901234567`.
4. **Ghi nhận thời điểm đọc** (`readAt`) để màn hình hiện "Đã đọc lúc 08:30".

### Lỗi từ Google → thông báo cho Admin

| Google trả                   | Mã lỗi               | Thông báo                                                                                |
| ---------------------------- | -------------------- | ---------------------------------------------------------------------------------------- |
| 403                          | `SHEET_NOT_SHARED`   | "Hệ thống chưa có quyền đọc Sheet. Hãy chia sẻ quyền Người xem cho `<GOOGLE_SA_EMAIL>`." |
| 404                          | `SHEET_NOT_FOUND`    | "Không tìm thấy Sheet, kiểm tra lại link."                                               |
| 429                          | `SHEET_RATE_LIMITED` | "Google đang giới hạn số lần đọc, thử lại sau ít phút."                                  |
| quá `SHEETS_READ_TIMEOUT_MS` | `SHEET_TIMEOUT`      | "Google phản hồi chậm, thử lại."                                                         |

Lỗi cấu hình phía server trả **503**: `SHEET_NOT_CONFIGURED` (thiếu biến trong `.env`), `SHEET_AUTH_FAILED` (khóa sai, Google từ chối service account, hoặc chưa bật Google Sheets API). Link sai định dạng trả **422** `SHEET_URL_INVALID` mà không gọi Google.

---

## 6. Chuẩn hóa (`SheetParser`)

| Dữ liệu              | Quy tắc                                                                                                         |
| -------------------- | --------------------------------------------------------------------------------------------------------------- |
| Mọi ô                | `trim()`, gộp nhiều khoảng trắng thành một; dòng trống hoàn toàn thì bỏ qua                                     |
| Mã hành khách, mã xe | Viết hoa: `p001` → `P001`                                                                                       |
| Email                | Viết thường                                                                                                     |
| SĐT                  | Bỏ khoảng trắng, dấu chấm, gạch; `+84` → `0`; 9 chữ số thì thêm `0` đầu; hợp lệ khi đúng 10 số bắt đầu bằng `0` |
| `Tham gia`           | Về `true` / `false` theo mục 4                                                                                  |
| Thời gian Round      | Parse `dd/MM/yyyy HH:mm` theo múi giờ `Asia/Ho_Chi_Minh`, lưu ISO 8601                                          |
| Số dòng              | Giữ số dòng gốc trên Sheet (dòng 2 = dữ liệu đầu tiên) để báo lỗi đúng vị trí                                   |

---

## 7. Kiểm tra (`SheetValidator`)

Mỗi vấn đề có dạng `{ severity, code, tab, row, column, message }`. Màn 2a hiển thị danh sách, bấm vào thì cuộn tới dòng và tô màu (vàng: cảnh báo, đỏ: lỗi).

### Lỗi – chặn "Tiếp tục" và "Tạo Trip"

| Mã                                              | Ví dụ                                               |
| ----------------------------------------------- | --------------------------------------------------- |
| `SHEET_TAB_MISSING`                             | Không có tab `Xe`                                   |
| `COLUMN_MISSING`                                | Tab `Hành khách` thiếu cột `Họ tên`                 |
| `PASSENGER_CODE_EMPTY` / `PASSENGER_NAME_EMPTY` | Dòng 9 thiếu mã                                     |
| `PASSENGER_CODE_DUPLICATE`                      | `P003` ở dòng 4 và dòng 13                          |
| `BUS_CODE_DUPLICATE`                            | `BUS01` khai hai lần                                |
| `BUS_NOT_FOUND`                                 | Hành khách P020 xếp `BUS09` nhưng tab `Xe` không có |
| `ROUND_TIME_INVALID`                            | `32/10/2026 06:30`                                  |
| `ROUND_OUT_OF_TRIP`                             | Round ngoài khoảng ngày bắt đầu – kết thúc của Trip |
| `GUIDE_EMAIL_INVALID`                           | `tranminh@`                                         |
| `ASSIGNMENT_GUIDE_UNKNOWN`                      | Ô phân công ghi email không có trong tab `Guide`    |
| `GUIDE_EMAIL_IS_ADMIN`                          | Email trùng tài khoản Admin                         |
| `ASSIGNMENT_GUIDE_CONFLICT`                     | Một Guide được giao 2 xe trong cùng một Round       |

### Cảnh báo – cho đi tiếp, hiện lại ở bước 3

| Mã                        | Ví dụ                                                     |
| ------------------------- | --------------------------------------------------------- |
| `PASSENGER_PHONE_EMPTY`   | P007 thiếu SĐT                                            |
| `PASSENGER_PHONE_INVALID` | `090 123`                                                 |
| `PASSENGER_NOT_JOINING`   | `Tham gia = FALSE` (bỏ chọn sẵn ở bước 3)                 |
| `BUS_OVER_CAPACITY`       | BUS03 sức chứa 29 nhưng có 31 khách tham gia              |
| `ASSIGNMENT_MISSING`      | BUS02 – Round 3 chưa có Guide                             |
| `GUIDE_WILL_BE_CREATED`   | `do.quan@tour.vn` chưa có tài khoản, sẽ được tạo          |
| `GUIDE_INACTIVE`          | Tài khoản Guide đang bị khóa, sẽ được mở lại khi tạo Trip |

### Hợp đồng API preview

`POST /api/trips/sheet-preview` – chỉ Admin (`JwtAuthGuard` + `@Roles('ADMIN')`), rate limit `sheet:preview` 10 lần/phút/Admin (`RATE_LIMIT_SHEET_PREVIEW_PER_MIN`).

`GET /api/trips/sheet-service-account` → `{ "email": "tour-sheet-reader@..." }` để màn hình bước 1 hiện "Chia sẻ Sheet cho email này".

```jsonc
// Request
{ "sheetUrl": "https://docs.google.com/spreadsheets/d/1AbC.../edit",
  "startDate": "20/10/2026",   // tùy chọn – có thì kiểm tra ROUND_OUT_OF_TRIP
  "endDate": "22/10/2026" }

// Response 200
{
  "sheet": { "spreadsheetId": "1AbC...", "title": "Hạ Long T10", "readAt": "2026-10-15T01:30:00Z" },
  "summary": { "passengers": 60, "joining": 58, "buses": 3, "rounds": 3, "guides": 7, "assignments": 9,
               "errors": 1, "warnings": 2 },
  "data": {
    "passengers": [{ "row": 2, "code": "P001", "fullName": "Nguyễn Văn An", "phone": "0901234567",
                     "busCode": "BUS01", "note": null, "joining": true }],
    "buses":      [{ "row": 2, "code": "BUS01", "plate": "29B-123.45", "capacity": 45, "note": null }],
    "rounds":     [{ "row": 2, "order": 1, "name": "Đón khách", "startAt": "2026-10-19T23:30:00Z" }],
    "guides":     [{ "row": 2, "email": "tran.minh@tour.vn", "fullName": "Trần Minh",
                     "phone": "0911111111", "account": "EXISTING" }],
    "assignments":[{ "row": 2, "busCode": "BUS01", "roundOrder": 1, "guideEmail": "tran.minh@tour.vn" }]
  },
  "issues": [
    { "severity": "ERROR", "code": "PASSENGER_CODE_DUPLICATE", "tab": "Hành khách", "row": 13,
      "column": "Mã", "message": "Mã P003 trùng với dòng 4" },
    { "severity": "WARNING", "code": "PASSENGER_PHONE_EMPTY", "tab": "Hành khách", "row": 8,
      "column": "Số điện thoại", "message": "P007 chưa có số điện thoại" }
  ]
}
```

`account` của Guide: `EXISTING` | `WILL_CREATE` | `INACTIVE`. Lỗi đọc Sheet (mục 5) trả `422` với `{ code, message }`.

---

## 8. Lưu nháp và tạo Trip

### Trạng thái Trip

```text
DRAFT ──"Tạo Trip"──► READY ──mở Round đầu──► IN_PROGRESS ──đóng Round cuối──► COMPLETED
  │
  └── xóa được; Guide KHÔNG thấy; không mở Round được
```

### "Lưu nháp" (`status: DRAFT`)

- Lưu **toàn bộ dữ liệu của wizard** (thông tin Trip + 5 nhóm dữ liệu + các chỉnh sửa ở bước 3) vào **một cột JSONB** `trips.draft_data`, cùng `sheet_url`, `name`, `code`.
- **Cho phép còn lỗi**: nháp dùng để làm dở, quay lại sau. Chỉ bắt buộc có tên Trip.
- **Không** ghi các bảng `trip_buses`, `trip_passengers`, `rounds`, `round_bus_guides`, **không tạo tài khoản Guide**. Lý do: nháp có thể bị bỏ; nếu ghi bảng chuẩn và tạo tài khoản thì phải dọn rác, và dữ liệu lỗi (trùng mã) sẽ vi phạm ràng buộc `UNIQUE`.
- Mở lại nháp → nạp `draft_data` vào bước 3. Có nút "Đọc lại từ Sheet" (hỏi xác nhận vì sẽ mất chỉnh sửa tay).

### "Tạo Trip" (`status: READY`)

Trong **một transaction**:

1. Kiểm tra lại toàn bộ như mục 7 (không tin kết quả preview, vì dữ liệu nằm ở trình duyệt). Còn lỗi → `422` kèm `issues`, không ghi gì.
2. Tạo hoặc cập nhật tài khoản Guide (mục 9).
3. Ghi `trips` (hoặc cập nhật bản nháp thành `READY`, xóa `draft_data`), `buses` / `trip_buses`, `trip_passengers`, `rounds`, `round_bus_guides`, và **tạo sẵn `round_attendance`** cho mọi khách × mọi Round (`UNMARKED` hoặc `EXCUSED`).
4. Lỗi bất kỳ bước nào → rollback toàn bộ.

Chống tạo trùng: nút bị khóa khi đang gửi; `trips.code` có ràng buộc `UNIQUE`; request kèm header `Idempotency-Key` (UUID sinh ở trình duyệt khi mở wizard).

### Hợp đồng API

| Endpoint                        | Mô tả                                                                                                 |
| ------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `POST /api/trips/sheet-preview` | Đọc + kiểm tra, không ghi DB (mục 7)                                                                  |
| `POST /api/trips`               | Body `{ status: 'DRAFT' \| 'READY', trip, passengers, buses, rounds, guides, assignments, sheetUrl }` |
| `PUT /api/trips/:id/draft`      | Cập nhật nháp                                                                                         |
| `POST /api/trips/:id/publish`   | Nháp → `READY` (chạy đúng các bước "Tạo Trip")                                                        |
| `DELETE /api/trips/:id`         | Chỉ xóa được Trip `DRAFT`                                                                             |

> Thay đổi so với `docs/tour-attendance-project-structure.md` mục 4.1: `POST /trips/:id/sheet/preview` → `POST /trips/sheet-preview` (không cần Trip tồn tại trước), để đúng nguyên tắc "đọc Sheet không ghi DB".

---

## 9. Tự động tạo tài khoản Guide

Khi bấm **"Tạo Trip"** (không phải khi lưu nháp), với mỗi email trong tab `Guide`:

| Tình huống              | Xử lý                                                                                                                |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Email chưa có tài khoản | Tạo user role `GUIDE`, `full_name` + SĐT lấy từ Sheet, **mật khẩu tạm ngẫu nhiên**, cờ `must_change_password = true` |
| Đã có, đang hoạt động   | Dùng lại, không sửa họ tên (tránh Sheet ghi đè dữ liệu người dùng đã tự sửa)                                         |
| Đã có nhưng bị khóa     | Mở lại (`is_active = true`) – đã cảnh báo ở bước 2a                                                                  |
| Email là Admin          | Lỗi `GUIDE_EMAIL_IS_ADMIN`, không tạo Trip                                                                           |

**Giao mật khẩu cho Guide** (chưa có máy chủ email):

- Sau khi tạo Trip, màn hình hiện **một lần duy nhất** bảng "Tài khoản mới": email + mật khẩu tạm, có nút "Sao chép tất cả" để Admin gửi qua Zalo. Mật khẩu chỉ lưu dạng băm, đóng màn hình là không xem lại được.
- Guide đăng nhập lần đầu → app bắt **đổi mật khẩu** (`must_change_password`).
- Admin quên gửi → trang Tài khoản có nút "Đặt lại mật khẩu" sinh mật khẩu tạm mới.
- Về sau có SMTP thì thay bằng email mời đặt mật khẩu.

Cần migration: thêm cột `users.phone`, `users.must_change_password`.

---

## 10. Bảo mật và giới hạn

- `GOOGLE_SA_PRIVATE_KEY` chỉ nằm trong `.env` / secret của server, không commit, không log.
- Chỉ Admin gọi được preview; áp rate limit (ví dụ 10 lần/phút/user) vì mỗi lần là một lượt gọi Google API có hạn mức.
- Chỉ chấp nhận link `docs.google.com/spreadsheets/d/...`.
- Dữ liệu preview có SĐT hành khách: không ghi log nội dung, chỉ log `spreadsheetId`, số dòng, số lỗi.
- Giới hạn kích thước: tối đa ví dụ 2.000 hành khách / 50 xe / 30 Round mỗi Trip; vượt thì báo lỗi thay vì xử lý.

---

## 11. Cấu trúc code

```text
packages/shared/src/sheet-import.ts      # kiểu dữ liệu preview + mã lỗi, dùng chung API và Admin Web
apps/api/src/
├─ config/google.config.ts               # GOOGLE_SA_EMAIL, GOOGLE_SA_PRIVATE_KEY, SHEETS_READ_TIMEOUT_MS
├─ scripts/sheet-preview.cli.ts          # lệnh chạy thử đọc Sheet thật (mục 13)
└─ modules/sheets/
   ├─ README.md                          # tài liệu này
   ├─ sheets.module.ts
   ├─ sheets.controller.ts               # POST /trips/sheet-preview, GET /trips/sheet-service-account
   ├─ sheets.service.ts                  # tách link → đọc → buildSheetPreview + tra tài khoản Guide
   ├─ google-sheets.client.ts            # ký JWT, token, metadata, batchGet, ánh xạ lỗi (mục 5); createSpreadsheet (Trip nhập thủ công)
   ├─ apps-script.client.ts              # gọi Apps Script tạo Sheet (ký HMAC) – apps-script/create-trip-sheet
   ├─ sheet-writer.ts                    # dữ liệu Trip → 5 tab đúng định dạng parser (xem trips/README mục 4b)
   ├─ sheet-parser.ts                    # tìm cột theo tiêu đề, chuẩn hóa từng ô (mục 6)
   ├─ sheet-validator.ts                 # lỗi / cảnh báo liên dòng, liên tab (mục 7) – hàm thuần
   ├─ sheet-preview.ts                   # ghép parser + validator + tài khoản Guide → response
   ├─ sheet-text.util.ts                 # SĐT, ngày giờ VN, tham gia, tách spreadsheetId
   ├─ sheet-read.exception.ts            # lỗi 422 / 503 có mã
   ├─ dto/sheet-preview.dto.ts
   ├─ __fixtures__/sample-sheet.ts       # dữ liệu mẫu 5 tab cho test
   └─ *.spec.ts                          # unit test, Google giả lập
apps/api/test/sheets.int-spec.ts         # HTTP: quyền Admin, 422, rate limit (cần Redis)
docs/templates/tour-sheet-template.xlsx  # Sheet mẫu 5 tab + tab Hướng dẫn
```

Giai đoạn 2: `modules/trips/` – lưu nháp, tạo Trip, publish, tạo tài khoản Guide (xem `modules/trips/README.md`).

Validator là **hàm thuần** (vào dữ liệu đã chuẩn hóa, ra danh sách issue), nên test được không cần Google và dùng lại nguyên vẹn khi "Tạo Trip" kiểm tra lại.

---

## 12. Trạng thái và thứ tự làm

Giai đoạn 1 – đọc Sheet:

- [x] Tạo service account, bật Sheets API (`tour-sheet-reader@artiumweb.iam.gserviceaccount.com`)
- [x] Sheet mẫu 5 tab: `docs/templates/tour-sheet-template.xlsx`
- [x] `GoogleSheetsClient` + xử lý lỗi 403/404/429/timeout/cấu hình sai
- [x] `SheetParser` + `SheetValidator` + unit test
- [x] `POST /api/trips/sheet-preview`, `GET /api/trips/sheet-service-account`
- [ ] Chạy thử với Sheet thật (mục 13.2)
- [x] Admin Web: bước 1 gọi API, trang 2a Xác nhận Sheet, trang 3 Xem lại và tạo (mục 14)

Giai đoạn 2 – lưu:

- [x] Migration 10 bảng theo `docs/database.md` (không còn bảng `passengers`); thêm `users.phone`, `users.must_change_password`, `users.created_at`
- [x] `POST /api/trips` (DRAFT / READY), `GET` + `PUT /:id/draft`, `POST /:id/publish`, `DELETE /:id` (chỉ nháp)
- [x] Tự tạo tài khoản Guide + màn hình "Tài khoản mới" (mật khẩu tạm hiện một lần)
- [x] Cột tùy chọn "Không tham gia Round" → `EXCUSED`; biển số, sức chứa bắt buộc
- [ ] Trang danh sách Trip đọc API thật (`GET /api/trips`) – hiện vẫn dùng dữ liệu mẫu
- [ ] Mở lại nháp từ danh sách Trip (API `GET /api/trips/:id/draft` đã có)
- [ ] Mobile: bắt đổi mật khẩu khi `must_change_password`

---

## 13. Chạy test và chạy thử

Chạy từ thư mục gốc repo.

### 13.1. Test tự động (không gọi Google thật)

```bash
pnpm build:shared                              # API đọc kiểu SheetPreviewResponse từ packages/shared/dist
pnpm --filter @tour/api test                   # unit: parser, validator, client (Google giả lập)
pnpm --filter @tour/api test src/modules/sheets   # chỉ test module sheets
pnpm --filter @tour/api test:int test/sheets.int-spec.ts   # HTTP: cần Redis (docker compose ... up -d redis)
```

| File                           | Kiểm tra                                                                                                                                     |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `sheet-text.util.spec.ts`      | SĐT (+84, mất số 0, sai), Tham gia, ngày giờ VN → UTC, ngày không tồn tại, tách link (chặn domain lạ)                                        |
| `sheet-parser.spec.ts`         | Dữ liệu mẫu, cột đổi thứ tự / viết khác dấu, dòng trống, thiếu cột, tab rỗng, ô sai định dạng, Phân công theo tên Round, vượt giới hạn       |
| `sheet-validator.spec.ts`      | Từng mã lỗi / cảnh báo ở mục 7, trạng thái tài khoản Guide, thứ tự sắp xếp                                                                   |
| `google-sheets.client.spec.ts` | Chữ ký JWT RS256 kiểm bằng public key, URL batchGet, dùng lại token, khớp tên tab, ánh xạ 403/404/429/500, timeout, mất mạng, thiếu cấu hình |
| `sheet-preview.spec.ts`        | Ghép kết quả, thiếu tab, tra tài khoản                                                                                                       |
| `test/sheets.int-spec.ts`      | 401 / 403 Guide / 200 Admin, 422 link sai, 422 chưa chia sẻ, rate limit 10 lần/phút                                                          |

### 13.2. Chạy thử với Sheet thật

1. Mở Google Drive → **Mới → Tải tệp lên** → chọn `docs/templates/tour-sheet-template.xlsx` → mở file → **Tệp → Lưu dưới dạng Google Trang tính**.
2. Bấm **Chia sẻ** → thêm `GOOGLE_SA_EMAIL` (trong `.env`) với quyền **Người xem**.
3. Chạy (không cần bật API, PostgreSQL hay Redis):

```bash
pnpm build:shared
pnpm --filter @tour/api sheet:preview "https://docs.google.com/spreadsheets/d/<ID>/edit" --start 20/10/2026 --end 22/10/2026
```

Kết quả mong đợi với Sheet mẫu: `Hành khách 10 (tham gia 9) · Xe 3 · Round 3 · Guide 7 · Phân công 9`, `Lỗi 0 · Cảnh báo 1` (P010 không tham gia). Thêm `--json` để xem toàn bộ dữ liệu như API trả về.

Thử các tình huống lỗi: bỏ chia sẻ → `SHEET_NOT_SHARED`; sửa một mã hành khách trùng → `PASSENGER_CODE_DUPLICATE`; đổi tên tab → `SHEET_TAB_MISSING`.

### 13.3. Gọi qua API

```bash
pnpm --filter @tour/api dev
TOKEN=$(curl -s localhost:3000/api/auth/login -H 'content-type: application/json' \
  -d '{"email":"admin@tour.com","password":"123456"}' | node -pe 'JSON.parse(require("fs").readFileSync(0)).accessToken')
curl -s localhost:3000/api/trips/sheet-preview -H "Authorization: Bearer $TOKEN" \
  -H 'content-type: application/json' \
  -d '{"sheetUrl":"https://docs.google.com/spreadsheets/d/<ID>/edit","startDate":"20/10/2026","endDate":"22/10/2026"}'
```

Qua API thì cột `account` của Guide có giá trị thật (`EXISTING` / `WILL_CREATE` / `INACTIVE`) vì được tra trong database.

---

## 14. Giao diện Admin Web

| Route                  | Trang                                  | Ghi chú                                                                                                                                                                                       |
| ---------------------- | -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/trips/create`        | `pages/CreateTripPage.tsx` – bước 1    | Hiện email service account + nút sao chép; "Đọc dữ liệu từ Sheet" gọi preview, lỗi hiện ngay dưới nút                                                                                         |
| `/trips/create/sheet`  | `pages/SheetConfirmPage.tsx` – bước 2a | Banner đã đọc lúc…, nút Đọc lại, 4 ô số liệu, hộp lỗi (đỏ) / cảnh báo (vàng) bấm để nhảy tới dòng, 5 tab dạng bảng tính có số dòng gốc, lọc "chỉ dòng có vấn đề". Còn lỗi thì khóa "Tiếp tục" |
| `/trips/create/review` | `pages/ReviewTripPage.tsx` – bước 3    | Sửa thông tin Trip, tham gia, xe dự kiến, Guide theo Xe × Round (tô đỏ khi một Guide 2 xe cùng Round); kiểm tra lại ngay trên trình duyệt; "Lưu nháp" / "Tạo Trip" gửi `CreateTripRequest`    |

- Dữ liệu 3 bước nằm trong `features/create-trip/CreateTripWizardProvider.tsx` và `sessionStorage` (F5 không mất), **không ghi database** tới khi bấm "Lưu nháp" / "Tạo Trip".
- `src/lib/api.ts`: access token giữ trong bộ nhớ (lưu sau khi đăng nhập), gặp 401 thì tự gọi `/api/auth/refresh` bằng cookie rồi gửi lại; hết phiên thì về `/login?next=...`. "Đăng xuất" gọi `/api/auth/logout`.
- Vào thẳng `/trips/create/review` khi chưa đọc Sheet hoặc Sheet còn lỗi → tự chuyển về bước trước.

Chạy thử: `pnpm dev:api` + `pnpm dev:web`, đăng nhập `admin@tour.com` / `123456`, vào Trips → Tạo Trip, dán link Sheet mẫu (mục 13.2).
