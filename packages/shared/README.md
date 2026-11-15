# 📦 Shared Package – Data Contracts (@tour/shared)

Gói thư viện dùng chung chứa toàn bộ **Hợp đồng dữ liệu (Data Contracts)** của hệ thống, bao gồm kiểu dữ liệu TypeScript, Enums, hàm sinh MQTT Topic, hàm sinh Redis Key và Zod Validation Schema.

Cả 4 thành phần trong hệ sinh thái đều phụ thuộc vào package này:

- `apps/api` (NestJS)
- `apps/admin-web` (React)
- `apps/mobile` (React Native Expo)
- `scripts/simulate-clients.ts` (Script giả lập tải)

---

## 1. Nội dung chi tiết các file trong `src/`

| File                                                                                                 | Nội dung & Trách nhiệm                                                                                                                                                                                                                                                              |
| ---------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`enums.ts`](file:///Users/pham.quang.nam/GR2_TourAttendance/packages/shared/src/enums.ts)           | Định nghĩa các tập giá trị cố định: `AttendanceStatus` (`UNMARKED`, `PRESENT`, `ABSENT`), `RoundStatus` (`DRAFT`, `OPENED`, `CLOSED`), `EventResult` (`APPLIED`, `CONFLICT`, `REJECTED`, `DUPLICATE`), `UserRole` (`ADMIN`, `GUIDE`), `EventSource` (`MOBILE`, `SHEETS`, `SYSTEM`). |
| [`events.ts`](file:///Users/pham.quang.nam/GR2_TourAttendance/packages/shared/src/events.ts)         | Định nghĩa interface `AttendanceCommand` (lệnh gửi từ Client kèm UUID `eventId` và `baseVersion`) và `AppliedEvent` (kết quả sau khi Redis duyệt, kèm `appliedVersion` và `roundSeq`).                                                                                              |
| [`topics.ts`](file:///Users/pham.quang.nam/GR2_TourAttendance/packages/shared/src/topics.ts)         | Định nghĩa hàm sinh tên topic MQTT: `commands` (Client gửi lệnh), `events` (API phát tán kết quả), `status` (trạng thái mở/đóng round), `notify` (thông báo cá nhân), và `apiSharedCommands` (`$share/api/...` cho Shared Subscription).                                            |
| [`redis-keys.ts`](file:///Users/pham.quang.nam/GR2_TourAttendance/packages/shared/src/redis-keys.ts) | Định nghĩa hàm sinh Redis Keys có Hash Tag `{roundId}`: `round:{roundId}:state` (Hash), `round:{roundId}:events` (Stream), `round:{roundId}:seq` (Counter), `round:{roundId}:dedupe:<eventId>` (String TTL), `round:{roundId}:lock` (Lock đóng Round).                              |
| [`validators.ts`](file:///Users/pham.quang.nam/GR2_TourAttendance/packages/shared/src/validators.ts) | Schema Zod `AttendanceCommandSchema` giúp NestJS và Client kiểm tra tính hợp lệ của dữ liệu trước khi gửi vào broker.                                                                                                                                                               |
| [`index.ts`](file:///Users/pham.quang.nam/GR2_TourAttendance/packages/shared/src/index.ts)           | Export toàn bộ các module trên thành 1 điểm truy cập duy nhất.                                                                                                                                                                                                                      |

---

## 2. Hướng dẫn sử dụng trong các App

Trong file `package.json` của từng app con:

```json
{
  "dependencies": {
    "@tour/shared": "workspace:*"
  }
}
```

Trong mã nguồn TypeScript:

```typescript
import {
  AttendanceStatus,
  AttendanceCommand,
  MqttTopics,
  RedisKeys,
  AttendanceCommandSchema,
} from '@tour/shared';
```

---

## 3. Lệnh biên dịch

Khi bạn chỉnh sửa mã nguồn trong `packages/shared/src/`, hãy chạy lệnh sau để cập nhật thư mục `dist/`:

```bash
pnpm --filter @tour/shared build
```
