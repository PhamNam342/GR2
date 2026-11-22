# Apps Script – tạo Google Sheet cho Trip nhập thủ công

Khi Admin tạo Trip bằng cách **nhập thủ công**, API gọi script này để tạo một Google Sheet có đủ 5 tab
(Hành khách, Xe, Round, Guide, Phân công), rồi lưu link vào Trip.

Vì sao dùng Apps Script: service account **không có dung lượng Drive riêng**. Muốn nó tự tạo file thì
phải có Shared Drive, mà Shared Drive chỉ có ở Google Workspace (Gmail cá nhân và mail trường dùng
Microsoft 365 đều không có). Script này chạy dưới quyền **một tài khoản Gmail bình thường**, nên Sheet
nằm trong Drive của tài khoản đó.

```text
Admin bấm "Tạo Trip"
  → API lưu Trip (PostgreSQL)
  → API POST { payload, signature = HMAC-SHA256(APPS_SCRIPT_SECRET, payload) } tới Web app
  → Script kiểm chữ ký + thời gian (≤ 5 phút) → tạo Sheet → chia sẻ cho Admin + service account
  → trả { ok, spreadsheetId, url } → API lưu link vào Trip
```

Gọi lại với cùng Trip (nút "Thử lại tạo Sheet", mạng gửi lại) thì script trả **Sheet cũ**, không tạo trùng.

---

## Triển khai (khoảng 5 phút, làm một lần)

### 1. Tạo project

1. Đăng nhập **Gmail sẽ sở hữu các Sheet** (nên là Gmail dùng riêng cho đồ án), mở
   <https://script.google.com> → **Dự án mới**.
2. Đổi tên project, ví dụ `Tour Attendance – Sheet`.
3. Xóa nội dung mẫu trong `Code.gs`, dán toàn bộ file [`Code.gs`](./Code.gs) ở thư mục này → **Lưu** (Ctrl/Cmd + S).

### 2. Đặt khóa bí mật

1. Tạo một chuỗi ngẫu nhiên ≥ 32 ký tự, ví dụ trên máy:

   ```bash
   openssl rand -hex 32
   ```

2. Trong Apps Script: biểu tượng **⚙ Cài đặt dự án** (Project Settings) → kéo xuống
   **Thuộc tính tập lệnh** (Script properties) → **Thêm thuộc tính tập lệnh**:

   | Thuộc tính  | Giá trị                                                                        |
   | ----------- | ------------------------------------------------------------------------------ |
   | `SECRET`    | chuỗi vừa tạo                                                                  |
   | `FOLDER_ID` | _(tùy chọn)_ id thư mục Drive để gom các Sheet – phần sau `/folders/` trên URL |

3. **Lưu thuộc tính tập lệnh**.

### 3. Cấp quyền

1. Quay lại trình soạn thảo, ở thanh trên chọn hàm **`authorize`** → **Chạy**.
2. Google hỏi quyền → chọn đúng Gmail → nếu hiện _"Google chưa xác minh ứng dụng này"_:
   **Nâng cao** → **Đi tới … (không an toàn)** → **Cho phép**.
   (Đây là script của chính bạn nên Google chưa xác minh; chỉ tài khoản của bạn cấp quyền cho nó.)
3. Nhật ký thực thi hiện `Đã cấp quyền. SECRET hợp lệ: true` là được.

### 4. Deploy Web app

1. **Triển khai** (Deploy) → **Triển khai mới** (New deployment) → biểu tượng ⚙ → **Ứng dụng web**.
2. Thiết lập:
   - **Thực thi dưới dạng** (Execute as): **Tôi** (Me)
   - **Người có quyền truy cập** (Who has access): **Bất kỳ ai** (Anyone)
3. **Triển khai** → chép **URL ứng dụng web** (dạng `https://script.google.com/macros/s/…/exec`).

> "Bất kỳ ai" chỉ có nghĩa là gọi được URL mà không cần đăng nhập Google – API là server nên không
> đăng nhập được. Mọi request đều phải có chữ ký HMAC đúng `SECRET`, không có khóa thì script từ chối.

Kiểm tra nhanh: mở URL trên trình duyệt, thấy `{"ok":true,"service":"tour-trip-sheet","configured":true}`.

### 5. Cấu hình API

Trong `.env` ở thư mục gốc project:

```env
APPS_SCRIPT_WEBAPP_URL=https://script.google.com/macros/s/AKfy…/exec
APPS_SCRIPT_SECRET=<đúng chuỗi SECRET ở bước 2>
```

Khởi động lại API (`pnpm dev:api`), tạo thử một Trip nhập thủ công → màn kết quả hiện
**"Đã tạo Google Sheet"** và nút **Mở Sheet**.

`GOOGLE_SA_EMAIL` vẫn nên đặt: script chia sẻ Sheet cho service account để hệ thống đọc lại / đồng bộ về sau.

---

## Sửa code script sau này

Sửa `Code.gs` xong phải **Triển khai → Quản lý triển khai → ✏ Chỉnh sửa → Phiên bản: Phiên bản mới →
Triển khai**. Cách này giữ nguyên URL. Nếu tạo "Triển khai mới" thì URL đổi, phải cập nhật lại `.env`.

## Lỗi thường gặp

| Admin Web hiện                             | Nguyên nhân / cách sửa                                                                   |
| ------------------------------------------ | ---------------------------------------------------------------------------------------- |
| `Apps Script không trả JSON (HTTP …)`      | Chưa Deploy dạng Web app, chọn sai "Bất kỳ ai", hoặc dùng URL `/dev` thay vì `/exec`     |
| `Sai chữ ký – APPS_SCRIPT_SECRET khác …`   | `.env` và Script property `SECRET` không giống nhau (thừa dấu cách, xuống dòng…)         |
| `Chưa đặt Script property SECRET`          | Thiếu thuộc tính `SECRET` hoặc ngắn hơn 32 ký tự                                         |
| `Request đã hết hạn (lệch giờ quá 5 phút)` | Đồng hồ máy chạy API sai giờ – bật đồng bộ thời gian tự động                             |
| `Apps Script báo lỗi: … permission …`      | Chưa chạy `authorize` (bước 3), hoặc đã sửa code thêm dịch vụ mới → chạy lại `authorize` |
| `APPS_SCRIPT_WEBAPP_URL chưa đúng dạng …`  | `.env` còn giá trị mẫu `…/s/.../exec`                                                    |

## Giới hạn

- Sheet thuộc Gmail chủ script. Đổi tài khoản thì Sheet cũ vẫn ở tài khoản cũ.
- Apps Script có hạn mức tạo file mỗi ngày cho tài khoản Gmail thường – đủ dư cho quy mô đồ án.
- Mỗi lần tạo mất khoảng 2–5 giây.
