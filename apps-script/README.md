# 📊 Google Apps Script Integration (apps-script)

Thư mục chứa mã nguồn **Google Apps Script** viết bằng **TypeScript** (được quản lý triển khai qua công cụ **Google Clasp**). Thư mục này chịu trách nhiệm tích hợp **đồng bộ hai chiều** giữa Google Sheets và hệ thống NestJS Coordinator.

---

## 1. Trách nhiệm & Chức năng chính

- **Giao diện Admin thứ hai quen thuộc:** Cho phép ban tổ chức hoặc kế toán sử dụng giao diện Google Sheets quen thuộc để chuẩn bị danh sách tour, theo dõi tiến độ và kiểm tra sĩ số.
- **Đọc & Import dữ liệu chuyến đi:**
  - `readSheet.ts`: Quét các sheet "Hành khách", "Xe", "Chặng", "Hướng dẫn viên", chuẩn hóa định dạng dữ liệu và gửi sang NestJS API để xem trước (Preview) và nạp vào PostgreSQL.
- **Bắt sự kiện chỉnh sửa trên Sheet (Sheet ➔ NestJS):**
  - `onEdit.ts`: Tự động bắt sự kiện khi người dùng sửa đổi bất kỳ ô nào trên Google Sheets (ví dụ: đánh dấu có mặt, đổi xe được gán, cập nhật số điện thoại).
  - Tạo chữ ký bảo mật **HMAC SHA-256** bằng khóa bí mật `SHEETS_WEBHOOK_SECRET` và gửi Webhook về endpoint `/api/sheets/webhook`.
- **Cập nhật dữ liệu từ hệ thống vào Sheet (NestJS ➔ Sheet):**
  - `pushToSheet.ts`: Tiếp nhận dữ liệu điểm danh thời gian thực từ Mobile/Web gửi sang (thông qua hàng đợi BullMQ của NestJS), sau đó cập nhật tương ứng vào các ô trên Google Sheet.
- **Cơ chế Chống vòng lặp đồng bộ (Loop Prevention):**
  - _Vấn đề:_ Khi NestJS cập nhật vào Sheet -> Sheet kích hoạt sự kiện `onEdit` -> lại gửi webhook về NestJS -> tạo thành vòng lặp vô tận làm cạn kiệt Quota.
  - _Giải pháp:_ Gắn cờ metadata hoặc kiểm tra người sửa đổi. Nếu thao tác do Script tự động cập nhật thì **bỏ qua không gửi webhook**.
- **Tối ưu Quota Google Apps Script:**
  - Google có giới hạn số lần gọi URL (URL Fetch Quota). Mọi thao tác cập nhật đều được gom theo lô (batch update nhiều ô cùng lúc) thay vì ghi từng ô riêng lẻ.

---

## 2. Các luồng đồng bộ hai chiều (Sync Workflows)

### 🔄 Luồng 1: Người dùng sửa trên Sheet ➔ Cập nhật hệ thống (Sheet ➔ NestJS)

```
[Người dùng sửa ô Trạng thái trên Google Sheet]
                       │
             Trigger: onEdit(e)
                       │
             1. Kiểm tra ô bị sửa:
                - Chỉ xử lý nếu sửa cột 'Trạng thái' hoặc 'Xe thực tế'.
                - Bỏ qua nếu sửa các cột không liên quan.
                       │
             2. Tạo Payload và Chữ ký bảo mật:
                - Signature = HMAC_SHA256(payload, SHEETS_WEBHOOK_SECRET)
                       │
             3. Gửi HTTP POST tới NestJS API:
                URL: https://api.yourdomain.com/api/sheets/webhook
                Headers: { 'X-Sheets-Signature': Signature }
                       │
             [NestJS xác thực chữ ký và áp dụng Event vào Redis]
```

### 🔁 Luồng 2: Điểm danh trên Mobile ➔ Cập nhật ngược lại Sheet (NestJS ➔ Sheet)

```
[Guide điểm danh trên Mobile App]
                       │
           [NestJS Coordinator áp dụng Event]
                       │
       Đưa vào hàng đợi BullMQ: 'sheets-sync-queue'
       (Gom nhiều event trong 3-5 giây thành 1 mảng để tiết kiệm Quota)
                       │
             Worker gọi Google Web App URL:
             POST https://script.google.com/macros/s/.../exec
                       │
             doPost(e) trong pushToSheet.ts:
             - Mở khóa SessionLock để tránh xung đột ghi đồng thời
             - Đánh dấu cờ: isSystemUpdating = true
             - Ghi hàng loạt giá trị mới vào Sheet (Range.setValues)
             - Xóa cờ isSystemUpdating
```

---

## 3. Cấu trúc thư mục `apps-script/`

```text
apps-script/
├── appsscript.json            # File cấu hình môi trường Google Apps Script (V8 runtime, Timezone)
├── package.json               # Quản lý thư viện Types cho Google Apps Script (@types/google-apps-script)
├── tsconfig.json              # Cấu hình biên dịch TypeScript sang JavaScript Apps Script
├── README.md                  # Tài liệu hướng dẫn tích hợp và vận hành
└── src/
    ├── config.ts              # Chứa API URL và Webhook Secret bí mật
    ├── onEdit.ts              # Trigger bắt sự kiện chỉnh sửa trên giao diện Sheet
    ├── readSheet.ts           # Đọc toàn bộ danh sách khách, xe để gửi API xem trước/Import
    ├── pushToSheet.ts         # Xử lý doPost() tiếp nhận mảng cập nhật từ NestJS
    └── utils.ts               # Các hàm tiện ích: ký HMAC, định dạng ngày giờ, ánh xạ cột
```

---

## 4. Hướng dẫn thiết lập với Google Clasp

[Google Clasp](https://github.com/google/clasp) là công cụ dòng lệnh chính thức của Google giúp lập trình Apps Script cục bộ bằng TypeScript.

```bash
# 1. Cài đặt clasp toàn cục (nếu chưa có)
npm install -g @google/clasp

# 2. Đăng nhập tài khoản Google của bạn
clasp login

# 3. Tạo mới hoặc liên kết với Google Sheet đã có:
#    Cách A: Tạo mới Apps Script gắn liền với Sheet
cd apps-script
clasp create --title "Tour Attendance Integration" --type sheets

#    Cách B: Liên kết với Sheet ID đã có sẵn trên Google Drive
clasp clone <YOUR_SCRIPT_ID>

# 4. Đẩy mã nguồn từ máy lên Google Drive
clasp push

# 5. Mở giao diện lập trình web của Google Script để kiểm tra
clasp open
```
