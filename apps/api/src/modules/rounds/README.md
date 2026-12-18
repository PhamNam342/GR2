# Module rounds – mở / đóng Round và điểm danh qua MQTT

Thiết kế gốc: `docs/tour-attendance-project-structure.md` mục 4.1–4.5, `docs/database.md` mục 4.6–4.10.

Code được chia theo trách nhiệm (đọc README này cho cả 4 phần):

| Phần             | Thư mục                                       | Nội dung                                                                   |
| ---------------- | --------------------------------------------- | -------------------------------------------------------------------------- |
| Vòng đời Round   | `modules/rounds/`                             | `RoundsService` (mở, đóng, snapshot), `RoundSchedulerService` (lịch tự mở) |
| Điểm danh        | `modules/attendance/`                         | `AttendanceCommandHandler` – nhận lệnh MQTT, áp vào Redis                  |
| Sao lưu khi đóng | `modules/backup/`                             | `RoundBackupService` – ghi `round_attendance`, `round_events`              |
| Quyền / đọc Trip | `modules/trips/access/`, `trips/trip-query.*` | `TripAccessService`; `GET /trips/:id`, `/trips/:id/rounds`, `/me/trips`    |

```text
Admin Web ──REST──▶ RoundsController ──▶ RoundsService ──▶ PostgreSQL (rounds, round_attendance, round_events)
                                             │   ▲
Lịch tự mở (RoundSchedulerService) ──────────┘   │ đóng Round: ghi một lần
                                                 │
App Guide ──MQTT commands──▶ AttendanceCommandHandler ──▶ RoundStateService ──Lua──▶ Redis (State + Stream)
          ◀──MQTT events / status / notify── MqttService
```

## 1. Vòng đời Round

| Từ → tới          | Ai                                     | Việc làm                                                                                                                   |
| ----------------- | -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `DRAFT → OPENED`  | Lịch tự mở đúng giờ, hoặc Admin mở sớm | `opened_at`, nạp `round_attendance` vào Redis (version = `final_version`), Trip `READY → IN_PROGRESS`, phát `ROUND_OPENED` |
| `OPENED → CLOSED` | Admin, hoặc lịch tự mở Round kế tiếp   | Khóa → chặn lệnh mới → khách `UNMARKED` thành `ABSENT` → ghi PostgreSQL (1 transaction) → xóa Redis → phát `ROUND_CLOSED`  |

- Mỗi Trip chỉ **một** Round mở (`UQ_rounds_one_opened_per_trip`). Mở Round khác khi đang có Round mở → `409 ROUND_ANOTHER_OPEN`, trừ khi gửi `{"closePrevious": true}`.
- Round đã đóng không mở lại. Round cuối cùng đóng → Trip `COMPLETED`.
- Khi đóng, mỗi khách bị tự chuyển `ABSENT` có một Event `source = SYSTEM`, `created_by = NULL` trong `round_events` để truy vết.
- **Ghi PostgreSQL lỗi** → trả lỗi, Round vẫn `OPENED`, dữ liệu Redis giữ nguyên, Guide điểm danh tiếp; Admin đóng lại sau.
- Redis mất dữ liệu của Round (hết hạn TTL) → vẫn đóng được, dùng trạng thái trong PostgreSQL.

### Lịch tự mở

`RoundSchedulerService` chạy mỗi `ROUND_SCHEDULER_INTERVAL_MS` (mặc định 30 giây):

1. Lấy Round `DRAFT` đã tới giờ, **sớm nhất của mỗi Trip**, Trip đang `READY` / `IN_PROGRESS`.
2. Bỏ qua Round quá giờ hơn `ROUND_AUTO_OPEN_GRACE_MIN` (mặc định 360 phút) – ví dụ Trip tạo sau giờ Round. Admin mở tay.
3. Mở với `closePrevious: true`: Round đang mở của Trip được đóng trước.

Nhiều bản API: mỗi lượt giữ khóa Redis `scheduler:round-open`; `UPDATE … WHERE status = 'DRAFT'` chặn mở trùng.

## 2. REST

| Endpoint                       | Quyền                 | Ghi chú                                                               |
| ------------------------------ | --------------------- | --------------------------------------------------------------------- |
| `POST /api/rounds/:id/open`    | Admin                 | Body tùy chọn `{ "closePrevious": true }` → `RoundTransitionResponse` |
| `POST /api/rounds/:id/close`   | Admin                 | Trả `autoAbsent` (số khách tự thành Vắng), `eventsSaved`              |
| `GET /api/rounds/:id/snapshot` | Admin, Guide của Trip | Trạng thái hiện tại + `lastSeq`; Round đang mở đọc từ Redis           |
| `GET /api/trips/:id/rounds`    | Admin, Guide của Trip | Danh sách Round và trạng thái                                         |

"Guide của Trip" = được phân công ở bất kỳ Xe × Round nào của Trip (mọi Guide xem được cả Trip).

| HTTP | `code`               | Khi nào                                             |
| ---- | -------------------- | --------------------------------------------------- |
| 404  | `ROUND_NOT_FOUND`    | Sai id                                              |
| 403  | `ROUND_FORBIDDEN`    | Guide không thuộc Trip                              |
| 409  | `ROUND_ALREADY_OPEN` | Mở Round đang mở                                    |
| 409  | `ROUND_ANOTHER_OPEN` | Trip đang có Round khác mở (`openRoundId` kèm theo) |
| 409  | `ROUND_CLOSED`       | Mở / đóng Round đã đóng                             |
| 409  | `ROUND_NOT_OPEN`     | Đóng Round chưa mở                                  |
| 409  | `ROUND_BUSY`         | Bản API khác đang đóng Round này                    |
| 409  | `TRIP_NOT_ACTIVE`    | Trip nháp / đã hoàn thành / đã hủy                  |

## 3. MQTT

| Topic                                    | Hướng            | Nội dung                                                   |
| ---------------------------------------- | ---------------- | ---------------------------------------------------------- |
| `tour/{tripId}/round/{roundId}/commands` | App → API        | `AttendanceCommand` (QoS 1)                                |
| `tour/{tripId}/round/{roundId}/events`   | API → mọi client | `AttendanceEventMessage`: `APPLIED` / `CONFLICT` + `state` |
| `tour/{tripId}/round/{roundId}/status`   | API → mọi client | `RoundStatusMessage`, **retained**                         |
| `tour/{tripId}/notify/{userId}`          | API → một người  | Lệnh bị `REJECTED` + `reason`                              |

**Xác thực lệnh:** app gửi access token trong MQTT 5 user property:

```ts
client.publish(topic, JSON.stringify(command), {
  qos: 1,
  properties: { userProperties: { authorization: `Bearer ${accessToken}` } },
});
```

API kiểm tra token như REST (chữ ký, hạn, blacklist) và quyền vào Trip. Không có token → bỏ qua lệnh (không biết gửi phản hồi cho ai). ACL ở broker (Guide chỉ gửi `commands`, chỉ API gửi `events`) làm ở bước bảo mật EMQX.

**Kết quả một lệnh:**

| `result`   | Gửi tới  | Ý nghĩa                                                                                                                                                 |
| ---------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `APPLIED`  | `events` | Đã áp dụng; `appliedVersion`, `state` là trạng thái mới                                                                                                 |
| `CONFLICT` | `events` | `baseVersion` cũ – người khác vừa sửa; `state` là trạng thái hiện tại để app cập nhật lại                                                               |
| `REJECTED` | `notify` | `reason`: `UNAUTHENTICATED`, `FORBIDDEN`, `INVALID_COMMAND`, `ROUND_MISMATCH`, `ROUND_NOT_OPEN`, `NOT_IN_ROUND`, `UNKNOWN_BUS`, `ASSIGNED_BUS_REQUIRED` |

- Gửi lại cùng `eventId` (mạng chập chờn, outbox offline) → API phát lại **đúng kết quả lần đầu**, không áp dụng lần hai.
- `roundSeq` tăng dần trong Round: app so với `lastSeq` của snapshot để biết đã bỏ lỡ Event nào (bỏ lỡ → tải lại snapshot).
- `ATTENDANCE_MARKED` có thể kèm `newActualTripBusId` (khách lên nhầm xe: đánh Có mặt ở xe thực tế); đổi xe xếp dùng `ASSIGNMENT_CHANGED`.

## 4. Redis (mọi khóa có hash tag `{roundId}` và TTL `ROUND_STATE_TTL_SEC`, mặc định 7 ngày)

| Khóa                          | Kiểu   | Nội dung                                              |
| ----------------------------- | ------ | ----------------------------------------------------- |
| `round:{id}:state`            | Hash   | `tripPassengerId` → `PassengerRoundState` (JSON)      |
| `round:{id}:events`           | Stream | Lệnh đã xử lý (`seq`, `result`, `applied`, `event`)   |
| `round:{id}:seq`              | String | Bộ đếm `roundSeq`                                     |
| `round:{id}:meta`             | Hash   | `{ tripId, status: OPENED \| CLOSING }`               |
| `round:{id}:buses`            | Set    | `trip_bus_id` hợp lệ của Trip                         |
| `round:{id}:dedupe:<eventId>` | String | Kết quả lần đầu của lệnh – chống xử lý trùng          |
| `round:{id}:lock`             | String | Khóa đóng Round (token, giải phóng bằng Lua đúng chủ) |

Script Lua (`round-state/round-state.lua.ts`) làm trong **một lần gọi**: kiểm tra Round mở → chống trùng → so version → cập nhật State → ghi Stream. Nhiều bản API cùng xử lý vẫn chỉ một lệnh thắng.

Tài khoản Redis cần quyền `EVALSHA`, `XADD`, `XRANGE`, `HSET`, `SADD`, `EXPIRE` trên vùng khóa của API.

## 5. Biến môi trường

| Biến                          | Mặc định | Ý nghĩa                            |
| ----------------------------- | -------- | ---------------------------------- |
| `MQTT_ENABLED`                | `true`   | `false` → API không kết nối broker |
| `ROUND_SCHEDULER_ENABLED`     | `true`   | Tự mở Round đúng giờ               |
| `ROUND_SCHEDULER_INTERVAL_MS` | `30000`  | Chu kỳ kiểm tra                    |
| `ROUND_AUTO_OPEN_GRACE_MIN`   | `360`    | Quá giờ lâu hơn thì không tự mở    |
| `ROUND_STATE_TTL_SEC`         | `604800` | TTL khóa Redis của Round đang mở   |
| `ROUND_CLOSE_LOCK_MS`         | `60000`  | Thời gian giữ khóa đóng Round      |

`/api/health/ready` kiểm tra cả MQTT (`DISABLED` khi tắt).

## 6. Kiểm thử

`test/rounds.int-spec.ts` chạy trên PostgreSQL, Redis và **broker MQTT thật** (`MQTT_URL_TEST`, mặc định `mqtt://localhost:1883`; thiếu broker thì bỏ qua). Phủ: mở/đóng và quyền, retained status, snapshot, `APPLIED` / `CONFLICT` / gửi trùng, 20 lệnh song song chỉ 1 thắng, các lý do `REJECTED`, khách lên nhầm xe, đóng Round song song, ghi PostgreSQL lỗi thì giữ Redis, lịch tự mở, Trip `COMPLETED`.

Kiểm tra kết nối broker trên máy: `pnpm check:mqtt`.

> **Tắt `pnpm dev:api` khi chạy test tích hợp.** API đang chạy cũng đăng ký `$share/api/...` trên cùng broker, nên broker chia lệnh của test cho cả hai bản API → test nhận kết quả sai. (Đây chính là shared subscription hoạt động đúng.)
