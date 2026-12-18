# 📱 Mobile Guide App – Tour Guide Attendance (@tour/mobile)

## Chạy app (Expo SDK 58, Expo Router)

```bash
pnpm install                 # ở thư mục gốc repo
pnpm dev:infra               # PostgreSQL, Redis, EMQX
pnpm dev:api                 # API :3000
pnpm dev:mobile              # = expo start trong apps/mobile
```

- Quét QR bằng **Expo Go** (SDK 58) trên điện thoại **cùng Wi-Fi** với máy tính. App tự gọi API `http://<IP máy tính>:3000` và MQTT `ws://<IP máy tính>:8083/mqtt`; đổi địa chỉ bằng `apps/mobile/.env` (xem `.env.example`).
- Đăng nhập bằng tài khoản Guide (mật khẩu được gửi qua email khi Admin tạo tài khoản / tạo Trip). Đổi mật khẩu: biểu tượng tài khoản ở "Chuyến của tôi" → Đổi mật khẩu. Quên mật khẩu: link ở màn đăng nhập.
- Expo Go trên store chưa hỗ trợ SDK 58 → chạy bản dev build: `npx expo run:android` / `npx expo run:ios` trong `apps/mobile`.
- macOS chặn cổng? Cho phép Node nhận kết nối trong _System Settings → Network → Firewall_.

### Cấu trúc

| Đường dẫn                                     | Vai trò                                                              |
| --------------------------------------------- | -------------------------------------------------------------------- |
| `src/app/`                                    | Route (Expo Router); mỗi file chỉ re-export màn hình trong features/ |
| `src/features/auth/`                          | Đăng nhập, AuthProvider                                              |
| `src/features/trips/`                         | Chuyến của tôi, chi tiết Trip                                        |
| `src/features/attendance/RoundScreen.tsx`     | **Bảng điểm danh**                                                   |
| `src/features/attendance/use-round.ts`        | Snapshot + Event realtime + outbox offline của một Round             |
| `src/features/attendance/attendance-logic.ts` | Logic thuần: áp lệnh chờ lên trạng thái, nhận Event, phát hiện bỏ lỡ |
| `src/lib/api.ts`                              | Phiên đăng nhập (SecureStore), tự làm mới access token, gọi REST     |
| `src/realtime/mqtt-client.ts`                 | Một kết nối MQTT qua WebSocket, gửi lệnh kèm token (user property)   |

Chi tiết: mục 3.

### Bảng điểm danh

- Mặc định lọc **xe mình phụ trách** trong Round; chip để xem xe khác hoặc tất cả.
- **Chạm ô tick**: Có mặt ↔ Chưa điểm danh (ghi luôn xe thực tế = xe mình). Khách xếp xe khác → hỏi xác nhận "đón lên xe của bạn".
- **Nhấn giữ dòng**: Có mặt · Vắng · Không tham gia (kèm lý do) · Đặt lại · Chuyển sang xe mình · Gọi điện.
- **Mất mạng**: thao tác vẫn ghi ngay trên máy (dòng hiện "Chờ gửi", thanh trên cùng đếm số thao tác chờ), tự gửi khi kết nối lại. Server bỏ qua lệnh trùng nên gửi lại an toàn.
- Người khác sửa cùng khách trước (CONFLICT) → app lấy trạng thái mới nhất và báo.
- Round chưa mở / đã đóng → chỉ xem.

---

Ứng dụng di động dành cho **Hướng dẫn viên (Tour Guide)**, được xây dựng bằng **React Native (Expo)** và **TypeScript**. Ứng dụng hỗ trợ cơ chế **Offline-first**, kết nối MQTT thời gian thực để điểm danh mượt mà ngay cả khi tour di chuyển qua vùng sóng 4G chập chờn.

---

## 1. Trách nhiệm & Chức năng chính

- **Đăng nhập & Nhận chuyến đi:**
  - Guide đăng nhập bằng tài khoản được Admin cấp.
  - Tự động hiển thị Chuyến đi hiện tại và Round đang mở mà Guide được phân công phụ trách.
- **Bảng điểm danh tiện lợi (Attendance Table):**
  - Danh sách hành khách hiển thị trực quan theo xe được phân công.
  - Thao tác 1-chạm: Đánh dấu Có mặt (`PRESENT`), Vắng mặt (`ABSENT`), hoặc Đặt lại (`UNMARKED`).
  - Nút gọi điện nhanh: Bấm trực tiếp vào số điện thoại hành khách để mở ứng dụng gọi điện thoại native (`Linking.openURL('tel:...')`).
  - Ghi chú riêng cho từng hành khách (ví dụ: say xe, ăn chay, mang theo trẻ nhỏ).
- **Cơ chế Hoạt động Ngoại tuyến (Offline-first):**
  - Lưu trữ `Snapshot` danh sách hành khách vào SQLite / Local Storage cục bộ.
  - Khi mất sóng hoặc ngắt kết nối MQTT:
    - Guide vẫn thao tác điểm danh bình thường trên app.
    - Trạng thái trên giao diện cập nhật ngay lập tức kèm biểu tượng **"Chờ đồng bộ" (Pending Sync)**.
    - Lệnh được ghi vào hàng đợi **`Outbox`** cục bộ kèm cờ `isOffline: true` và mốc thời gian thực tế `clientTs`.
  - Khi có mạng trở lại: Hàng đợi `Outbox` tự động gửi tuần tự các lệnh lên MQTT `commands`.
- **Xử lý hành khách đi nhầm xe (Cross-bus Passenger):**
  - Nếu Guide của Xe B bắt gặp hành khách thuộc danh sách Xe A:
  - Ứng dụng hiển thị Hộp thoại xác nhận: _"Hành khách [Tên] được phân công Xe 1, bạn có xác nhận đón lên Xe 2 không?"_.
  - Guide bấm "Xác nhận đón" -> Gửi lệnh cập nhật `newActualTripBusId` để cả hệ thống đều nhận biết khách đang ở đâu.
- **Cập nhật giao diện theo Version (Optimistic UI + Event Reconciliation):**
  - Lắng nghe topic `tour/<tripId>/round/<roundId>/events`.
  - So khớp `appliedVersion` của từng hành khách: Chỉ áp dụng thay đổi nếu version mới lớn hơn version hiện tại, loại bỏ nguy cơ ghi đè dữ liệu cũ khi nhận event trễ.

---

## 2. Các luồng xử lý chính (Workflows)

### 📶 Luồng 1: Điểm danh khi có mạng (Online Path)

```
[Guide bấm Có mặt]
       │
       ├── (1) Giao diện cập nhật lạc quan (Optimistic Update)
       │
       ├── (2) Tạo AttendanceCommand:
       │       - eventId: UUID v4 (sinh tại client)
       │       - baseVersion: version client đang thấy (ví dụ: 3)
       │       - newAttendanceStatus: 'PRESENT'
       │       - isOffline: false
       │       - clientTs: ISO 8601
       │
       └── (3) Publish lên MQTT topic:
               tour/<tripId>/round/<roundId>/commands (QoS 1)
                       │
               [NestJS xử lý Lua script]
                       │
       [Nhận AppliedEvent trên topic: tour/<tripId>/round/<roundId>/events]
       - Nếu result == 'APPLIED' ➔ Cập nhật version = 4, xóa cờ chờ duyệt.
       - Nếu result == 'CONFLICT' ➔ Bật cảnh báo: Có người khác vừa cập nhật trước bạn!
                                     Đồng bộ lại theo state mới nhất từ server.
```

### 📴 Luồng 2: Điểm danh khi mất mạng & Tự động đồng bộ (Offline ➔ Reconnect)

```
[Guide bấm Có mặt (Mất mạng)]
       │
       ├── (1) Nhận diện trạng thái: Mất kết nối MQTT / Không có Internet
       │
       ├── (2) Ghi vào hàng đợi SQLite:
       │       INSERT INTO outbox (eventId, commandPayload, status = 'PENDING')
       │
       └── (3) Giao diện hiển thị trạng thái "Có mặt" kèm nhãn vàng: [Chờ gửi...]
                       │
                       │ (Xe chạy đến khu vực có sóng 4G trở lại)
                       │
       [Phát hiện kết nối Internet & MQTT Connected]
       └── Outbox Worker kích hoạt:
           - Đọc tuần tự các command có status = 'PENDING'
           - Gửi lần lượt lên MQTT commands topic
           - Khi nhận AppliedEvent thành công ➔ Đánh dấu outbox status = 'SYNCED'
           - Cập nhật giao diện: Gỡ bỏ nhãn [Chờ gửi...]
```

---

## 3. Cấu trúc thư mục `apps/mobile/src/`

```text
apps/mobile/src/
├── app/                        # Expo Router – mỗi file là một route, chỉ re-export màn hình
│   ├── _layout.tsx             # Stack + chặn màn khi chưa đăng nhập (Stack.Protected)
│   ├── index.tsx               # → features/trips/MyTripsScreen
│   ├── sign-in.tsx             # → features/auth/SignInScreen
│   ├── trip/[tripId].tsx       # → features/trips/TripScreen
│   └── round/[roundId].tsx     # → features/attendance/RoundScreen
├── features/
│   ├── auth/                   # SignInScreen, AuthProvider (trạng thái đăng nhập cho UI)
│   ├── trips/                  # MyTripsScreen (GET /api/me/trips), TripScreen (Round, xe, Guide)
│   └── attendance/             # Bảng điểm danh
│       ├── RoundScreen.tsx
│       ├── components/         # SyncBadge, Stat, PassengerRow, ActionMenu (menu nhấn giữ)
│       ├── round.styles.ts
│       ├── use-round.ts        # Snapshot + Event realtime + outbox offline của một Round
│       └── attendance-logic.ts # Logic thuần: áp lệnh chờ, nhận Event, phát hiện bỏ lỡ
├── realtime/
│   ├── mqtt-client.ts          # Một kết nối MQTT qua WebSocket, gửi lệnh kèm token
│   └── use-trip-status.ts      # Trạng thái Round (retained) của một Trip
├── storage/
│   └── storage.ts              # SecureStore (phiên) + cache; GĐ8 thêm SQLite snapshot / outbox
├── components/ui.tsx           # Chip, Card, Button, Banner, EmptyState
└── lib/
    ├── api.ts                  # Phiên đăng nhập + gọi REST, tự làm mới token (không phụ thuộc React)
    ├── config.ts               # API_URL, MQTT_WS_URL
    ├── theme.ts
    └── use-fetch.ts            # Tải + cache dữ liệu màn hình
```

---

## 4. Hướng dẫn chạy ứng dụng

```bash
# 1. Khởi động Expo Dev Server
pnpm dev:mobile

# 2. Chạy trên thiết bị di động thật:
#    - Tải app "Expo Go" trên App Store (iOS) hoặc Google Play (Android).
#    - Quét mã QR hiển thị trên Terminal để mở ứng dụng ngay lập tức.

# 3. Chạy trên máy ảo:
#    - Bấm phím 'a' để mở Android Emulator
#    - Bấm phím 'i' để mở iOS Simulator (chỉ dành cho máy Mac)

# 4. Kiểm tra lỗi kiểu dữ liệu TypeScript
pnpm --filter @tour/mobile typecheck
```
