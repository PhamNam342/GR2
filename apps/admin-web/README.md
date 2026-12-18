# 🖥️ Admin Web – Tour Management Dashboard (@tour/admin-web)

Ứng dụng Web quản trị dành cho Điều hành viên (Admin), được xây dựng bằng **React + TypeScript + Vite**, kết hợp **TanStack Query** (quản lý state server) và **MQTT over WebSocket** (giám sát tiến độ điểm danh trực tiếp không cần tải lại trang).

---

## 1. Trách nhiệm & Chức năng chính

- **Tạo chuyến đi (Trip Wizard 4 bước):**
  1. _Bước 1: Thông tin chuyến đi_ (Tên tour, ngày khởi hành, ghi chú, liên kết Google Sheet).
  2. _Bước 2: Cấu hình các chặng (Rounds)_ (Ví dụ: Chặng 1 - Tập trung tại điểm hẹn, Chặng 2 - Xuất phát đi ăn trưa, Chặng 3 - Lên xe về khách sạn).
  3. _Bước 3: Gán Xe & Phân công Hướng dẫn viên_ (Chọn xe, chọn Guide phụ trách từng xe theo từng Round).
  4. _Bước 4: Nhập danh sách hành khách_ (Nhập thủ công hoặc Import từ Google Sheet có xem trước).
- **Màn hình Giám sát thời gian thực (Round Monitor):**
  - Kết nối trực tiếp với EMQX broker qua giao thức **MQTT over WebSocket** (`ws://localhost:8083/mqtt`).
  - Lắng nghe topic `tour/<tripId>/round/<roundId>/events`.
  - Cập nhật tiến độ từng xe ngay lập tức khi Guide tick trên Mobile: Tỉ lệ có mặt (`PRESENT`), vắng mặt (`ABSENT`), chưa đánh dấu (`UNMARKED`).
  - Cảnh báo trực quan màu đỏ/vàng khi có khách lên nhầm xe hoặc xảy ra xung đột dữ liệu (`CONFLICT`).
- **Xem trước & Import dữ liệu từ Google Sheets:**
  - Nhập URL Google Sheet -> Gọi API Preview -> Hiển thị bảng so sánh (diff) dữ liệu mới/cũ, cảnh báo số điện thoại trùng, sai định dạng trước khi ghi vào PostgreSQL.
- **Điều khiển trạng thái Round:**
  - Mở Round (kích hoạt luồng nạp Redis).
  - Đóng Round: Hộp thoại xác nhận hiển thị tổng kết số lượng khách đã có mặt/vắng mặt, gọi API đóng Round và xem kết quả sao lưu.
- **Quản lý danh mục & Thống kê:**
  - Quản lý danh mục xe (Buses), danh mục hành khách (Passengers), tài khoản người dùng (Accounts).
  - Thống kê lịch sử các Round đã đóng, thời gian điểm danh hoàn tất của từng xe.

---

## 2. Các luồng thao tác chính (Workflows)

### 📊 Luồng Giám sát điểm danh thời gian thực (Real-time Monitor)

```
[Admin Web Browser]
       │
       ├── (1) Gọi REST API: GET /api/rounds/:id/snapshot
       │   └── Nhận toàn bộ trạng thái hiện tại từ Redis Hash để vẽ giao diện ban đầu.
       │
       └── (2) Kết nối WebSocket: ws://localhost:8083/mqtt
           └── Subscribe topic: tour/<tripId>/round/<roundId>/events
           └── Subscribe topic: tour/<tripId>/round/<roundId>/status
                   │
           [Guide tick trên Mobile]
                   │
           (MQTT đẩy AppliedEvent xuống Browser)
                   │
           TanStack Query Cache / Local State cập nhật Delta:
           - Tăng/giảm số lượng Có mặt / Vắng mặt của Xe tương ứng.
           - Nếu có newActualTripBusId != newAssignedTripBusId -> Đánh dấu khách đi nhầm xe!
           - Nếu result == 'CONFLICT' -> Bật Toast cảnh báo xung đột thao tác!
```

### 📋 Luồng Nhập dữ liệu từ Google Sheet (Sheet Import with Preview)

```
[Admin Web]
    │
    ├── (1) Nhập URL Google Sheet ➔ Gửi POST /api/trips/:id/sheet/preview
    │
[NestJS API] ➔ Đọc Sheet qua Apps Script ➔ So khớp dữ liệu
    │
[Admin Web]
    │
    ├── (2) Hiển thị màn hình Xem trước (Preview Screen):
    │       - Danh sách hành khách hợp lệ (màu xanh).
    │       - Danh sách cảnh báo: Trùng SĐT, thiếu tên, không có xe (màu vàng/đỏ).
    │
    └── (3) Admin bấm "Xác nhận Nhập" ➔ Gửi POST /api/trips/:id/sheet/import
            Dữ liệu chính thức được lưu vào các bảng PostgreSQL.
```

---

## 3. Cấu trúc thư mục `apps/admin-web/src/`

```text
apps/admin-web/src/
├── main.tsx                    # Điểm khởi đầu, nạp index.css
├── app/App.tsx                 # Bảng route (react-router-dom)
├── pages/                      # Mỗi route một page – mỏng, ghép component từ features/
│   ├── LandingPage.tsx, LoginPage.tsx
│   ├── TripsPage.tsx           # Danh sách Trip
│   ├── CreateTripPage.tsx      # Tạo Trip bước 1
│   ├── SheetConfirmPage.tsx    # Bước 2a – từ Google Sheet
│   ├── ManualEntryPage.tsx     # Bước 2b – nhập thủ công
│   ├── ReviewTripPage.tsx      # Bước 3 – xem lại và tạo
│   ├── TripDetailPage.tsx      # Mở / đóng Round, theo dõi điểm danh trực tiếp
│   └── BusesPage.tsx           # Danh mục xe theo Trip, ảnh xe
├── features/
│   ├── create-trip/            # Wizard: context, kiểm tra dữ liệu, Stepper, SheetGrid…
│   │   └── manual/             # RoundStep, BusStep, GuideStep, PassengerStep (bước 2b)
│   ├── trip-detail/            # RoundTabs, AttendanceStats, AttendancePanel, PassengerRow, labels
│   ├── buses/                  # BusRow, bus-groups (gom xe theo Trip), api
│   └── trips-list/             # api
├── components/                 # AdminLayout, Sidebar, TopBar, ui/ (Card, Chip, ConfirmDialog…)
├── lib/                        # api (fetch + token), realtime (MQTT WebSocket), format
└── styles/                     # admin-ui.css (design system + class dùng chung), landing, login
```

Quy ước: CSS riêng của một feature nằm trong thư mục feature đó và chỉ page của feature import;
class dùng ở nhiều trang đặt trong `styles/admin-ui.css`.

---

## 4. Hướng dẫn chạy và Phát triển

```bash
# 1. Chạy Web Quản trị ở chế độ dev (tự động proxy request /api sang cổng 3000)
pnpm dev:web

# 2. Truy cập trình duyệt:
http://localhost:5173

# 3. Kiểm tra lỗi kiểu dữ liệu TypeScript
pnpm --filter @tour/admin-web typecheck

# 4. Đóng gói sản phẩm (Production Build)
pnpm --filter @tour/admin-web build
```
