# Cấu trúc dự án – Real-time Tour Management & Attendance System

## 1. Cây thư mục (monorepo)

Công cụ: **pnpm workspaces** _(đề xuất)_. Mỗi ứng dụng là một package riêng, dùng chung `packages/shared`.

```text
tour-attendance/
├─ apps/
│  ├─ api/                         # NestJS – Coordinator duy nhất
│  │  ├─ src/
│  │  │  ├─ main.ts
│  │  │  ├─ app.module.ts
│  │  │  ├─ config/                # đọc và kiểm tra biến môi trường
│  │  │  ├─ common/                # guards, filters, interceptors, decorators
│  │  │  ├─ database/              # kết nối PostgreSQL, migrations/, seeds/
│  │  │  └─ modules/
│  │  │     ├─ auth/               # đăng nhập, JWT, refresh token, RBAC
│  │  │     ├─ users/              # users, roles, hồ sơ, user_settings
│  │  │     ├─ catalog/            # buses, passengers (danh mục dùng lại)
│  │  │     ├─ trips/              # trips, trip_buses, trip_passengers
│  │  │     ├─ rounds/             # rounds, round_bus_guides, mở Round
│  │  │     ├─ attendance/         # Coordinator: nhận lệnh, kiểm tra, quyết định State
│  │  │     ├─ round-state/        # Redis: State, buffer Event, script Lua
│  │  │     ├─ realtime/           # MQTT: publish, subscribe, xác thực
│  │  │     ├─ sheets/             # xem trước import, webhook, hàng đợi đồng bộ
│  │  │     ├─ backup/             # đóng Round: ghi round_attendance, round_events
│  │  │     ├─ stats/              # View và truy vấn thống kê
│  │  │     ├─ notifications/      # thông báo Conflict, đi nhầm xe, Round mở/đóng
│  │  │     └─ health/             # /health/live, /health/ready
│  │  ├─ test/                     # integration và e2e
│  │  └─ Dockerfile
│  ├─ admin-web/                   # React + TypeScript + Vite (đề xuất)
│  │  └─ src/
│  │     ├─ app/                   # router, layout (Sidebar, Top bar)
│  │     ├─ pages/                 # trips, passengers, buses, accounts, settings, profile
│  │     ├─ features/              # create-trip (4 bước), round-monitor, sheet-import
│  │     ├─ components/            # Button, Field, Chip, Table, Modal, Toast (theo Design system)
│  │     └─ lib/                   # api client, auth, mqtt-ws (theo dõi realtime, tùy chọn)
│  └─ mobile/                      # React Native – app Tour Guide
│     └─ src/
│        ├─ app/                   # navigation, tab bar (Trip, Điểm danh, Hành khách, Tôi)
│        ├─ screens/               # Login, TripHome, Attendance, Passengers, Me, Profile, Settings
│        ├─ features/              # attendance-table, confirm-other-bus, offline-banner
│        ├─ storage/               # SQLite: snapshot, outbox
│        ├─ realtime/              # MQTT client, áp Event theo version
│        └─ lib/                   # api client, auth
├─ packages/
│  └─ shared/                      # dùng chung cho api, admin-web, mobile
│     └─ src/
│        ├─ events.ts              # kiểu Event điểm danh (mục 4.3)
│        ├─ topics.ts              # tên topic MQTT
│        ├─ redis-keys.ts          # hàm sinh khóa Redis
│        ├─ enums.ts               # AttendanceStatus, RoundStatus, EventResult...
│        └─ validators.ts          # schema kiểm tra dữ liệu (zod, đề xuất)
├─ apps-script/                    # Google Apps Script (quản lý bằng clasp)
│  ├─ src/{onEdit.ts,readSheet.ts,pushToSheet.ts,config.ts}
│  └─ appsscript.json
├─ infra/
│  ├─ docker-compose.yml           # PostgreSQL, Redis, EMQX (chạy khi code)
│  ├─ docker-compose.scale.yml     # thêm api x2 và nginx (cân bằng tải)
│  ├─ nginx/nginx.conf
│  ├─ postgres/init.sql
│  └─ redis/redis.conf             # bật AOF
├─ scripts/
│  └─ simulate-clients.ts          # giả lập nhiều Guide cùng điểm danh (kiểm thử đồng thời)
├─ docs/                           # tài liệu thiết kế, openapi.yaml, adr/ (quyết định kiến trúc)
├─ .github/workflows/ci.yml        # lint, test, build (T016)
├─ .env.example
├─ package.json
├─ pnpm-workspace.yaml
├─ tsconfig.base.json
└─ README.md
```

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
