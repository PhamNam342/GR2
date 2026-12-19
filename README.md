# 🌟 Real-time Tour Management & Attendance System

Hệ thống quản lý chuyến đi và điểm danh theo thời gian thực (Monorepo), được thiết kế theo mô hình **Hot Path (Realtime Redis + MQTT)** và **Cold Path (PostgreSQL)**, tối ưu cho bài toán đồng thời cao, chạy được ngoại tuyến (Offline-first) và hỗ trợ đồng bộ hai chiều với Google Sheets.

---

## 📚 Bản đồ Tài liệu dự án (Documentation Sitemap)

Mỗi thư mục trong dự án đều có tài liệu hướng dẫn chuyên sâu riêng:

| Thư mục                                                                                        | Tên module & Công nghệ                      | Mô tả chức năng & Luồng hoạt động                                                                                                                                                                                                                                                                                            |
| ---------------------------------------------------------------------------------------------- | ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`apps/api`](file:///Users/pham.quang.nam/GR2_TourAttendance/apps/api/README.md)               | **Backend Coordinator (NestJS)**            | Điều phối duy nhất, Hot Path Redis Lua script nguyên tử, MQTT Shared Subscription, đóng Round lưu PostgreSQL, đồng bộ Sheets.                                                                                                                                                                                                |
| [`apps/admin-web`](file:///Users/pham.quang.nam/GR2_TourAttendance/apps/admin-web/README.md)   | **Admin Web (React + Vite)**                | Tạo Trip 4 bước, quản lý tài khoản (mật khẩu gửi qua email), giám sát điểm danh thời gian thực qua WebSocket MQTT, xem trước và import từ Google Sheets, điều khiển Round.                                                                                                                                                   |
| [`apps/mobile`](file:///Users/pham.quang.nam/GR2_TourAttendance/apps/mobile/README.md)         | **Guide App (React Native Expo)**           | Điểm danh 1-chạm, gọi điện trực tiếp, phát hiện khách đi nhầm xe, cơ chế Offline-first lưu SQLite & hàng đợi Outbox.                                                                                                                                                                                                         |
| [`apps-script`](file:///Users/pham.quang.nam/GR2_TourAttendance/apps-script/README.md)         | **Google Sheets Sync (Clasp & TypeScript)** | Trigger `onEdit` đẩy webhook về NestJS, nhận thay đổi gom lô từ NestJS ghi vào Sheet, cơ chế chống lặp vòng vô tận.                                                                                                                                                                                                          |
| [`packages/shared`](file:///Users/pham.quang.nam/GR2_TourAttendance/packages/shared/README.md) | **Data Contracts (@tour/shared)**           | Thư viện dùng chung chứa Enums, Events, hàm sinh MQTT Topics, Redis Keys và Zod Schemas.                                                                                                                                                                                                                                     |
| [`infra`](file:///Users/pham.quang.nam/GR2_TourAttendance/infra)                               | **Infrastructure (Docker Compose)**         | Cấu hình PostgreSQL 16, Redis 7 (AOF + noeviction), EMQX 5 Broker và Nginx Load Balancer.                                                                                                                                                                                                                                    |
| [`docs`](file:///Users/pham.quang.nam/GR2_TourAttendance/docs)                                 | **Design Specs & Planning**                 | Cấu trúc chi tiết ([`tour-attendance-project-structure.md`](file:///Users/pham.quang.nam/GR2_TourAttendance/docs/tour-attendance-project-structure.md)) và Kế hoạch Gantt/Tasks ([`tour-attendance-ke-hoach-thuc-hien.xlsx`](file:///Users/pham.quang.nam/GR2_TourAttendance/docs/tour-attendance-ke-hoach-thuc-hien.xlsx)). |

---

## ⚡ Lệnh khởi chạy nhanh (Quick Start)

```bash
# 1. Khởi động hạ tầng Docker (PostgreSQL, Redis, EMQX)
pnpm dev:infra

# 2. Chạy migration cập nhật bảng CSDL
pnpm migration:run

# 3. Khởi động Backend API (http://localhost:3000/api)
pnpm dev:api

# 4. Khởi động Web Quản trị (http://localhost:5173)
pnpm dev:web

# 5. Khởi động Mobile Guide App (Quét mã QR bằng Expo Go)
pnpm dev:mobile

# 6. Khởi động kịch bản Cân bằng tải (2 bản API đằng sau Nginx)
pnpm dev:scale
```

**Gửi email tài khoản (Gmail):** điền `SMTP_USER` + `SMTP_PASS` (App Password 16 ký tự) vào `apps/api/.env` – xem [`apps/api/src/modules/mail/README.md`](apps/api/src/modules/mail/README.md). Chưa cấu hình thì `MAIL_TRANSPORT=log`: email (kèm mật khẩu) chỉ in ra console của API. **Không commit `.env`.**

---

## 🛠️ Kiểm tra chất lượng mã nguồn & CI/CD

```bash
# Kiểm tra định dạng code
pnpm format:check

# Tự động sửa định dạng code
pnpm format

# Kiểm tra lỗi kiểu dữ liệu TypeScript toàn bộ Monorepo
pnpm typecheck

# Chạy kiểm thử tự động (unit test, không cần Redis/PostgreSQL)
pnpm test

# Integration test của API (cần Redis: pnpm dev:infra)
pnpm --filter @tour/api test:int
```
