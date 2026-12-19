# Module users – quản lý tài khoản

Giao diện: canvas "Quản lý tài khoản – Admin Web" (5 artboard). Email: `modules/mail`.

## 1. Nguyên tắc

- **Không xóa tài khoản**, chỉ **khóa / mở khóa**: giữ lịch sử điểm danh (`round_events.created_by`).
- **Mật khẩu do hệ thống tạo và gửi qua email** khi tạo tài khoản. Người dùng đăng nhập được ngay; **muốn thì** tự đổi (`POST /api/auth/change-password`), không bắt buộc. Admin không bao giờ thấy mật khẩu.
- Luôn còn ít nhất **một Admin hoạt động**; Admin không tự khóa / tự đổi vai trò của mình.
- Đổi email, đổi vai trò, khóa → đăng xuất người đó khỏi mọi thiết bị.

## 2. API cho Admin – `/api/users` (chỉ ADMIN)

| Endpoint                                                                                     | Ghi chú                                                                                                                                   |
| -------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/users?role=ADMIN\|GUIDE&status=active\|locked\|never_logged_in&q=&page=&pageSize=` | `{ items, total, page, pageSize, counts }`. Mỗi item có `lastLoginAt`, `currentAssignment` (Round đang mở / sắp tới của Guide), `isSelf`. |
| `GET /api/users/:id`                                                                         | Thêm `assignments[]` (Trip × Round × Xe, tối đa 50) và `sessions[]` (thiết bị đang đăng nhập).                                            |
| `POST /api/users` `{ fullName, email, phone?, role }`                                        | 201 `{ user, emailSent }`. Gửi email lỗi vẫn tạo tài khoản (`emailSent: false`).                                                          |
| `PATCH /api/users/:id` `{ fullName?, email?, phone?, role? }`                                | Trả chi tiết. Không có trường mật khẩu.                                                                                                   |
| `POST /api/users/:id/lock`                                                                   | **Cần reauth** (`POST /api/auth/reauth` trước). Trả `affectedAssignments`: xe × Round chưa đóng người này đang phụ trách.                 |
| `POST /api/users/:id/unlock`                                                                 | Giữ mật khẩu cũ.                                                                                                                          |
| `POST /api/users/:id/reset-password` `{ logoutAll? }`                                        | Mật khẩu mới gửi email, mật khẩu cũ hết hiệu lực ngay. `{ emailSent }`.                                                                   |
| `GET /api/users/:id/sessions`                                                                | Thiết bị đang đăng nhập.                                                                                                                  |
| `DELETE /api/users/:id/sessions/:sid` · `POST /api/users/:id/sessions/revoke-all`            | Đăng xuất một / mọi thiết bị (204).                                                                                                       |

Tạo Trip cũng tạo tài khoản Guide mới và gửi email theo cùng mẫu; `createdGuides[].emailSent` cho biết email nào lỗi.

## 3. Mã lỗi

| HTTP | `code`                                        | Khi nào                                                                                     |
| ---- | --------------------------------------------- | ------------------------------------------------------------------------------------------- |
| 400  | `USER_INVALID`                                | Thiếu họ tên, email / SĐT sai dạng, vai trò lạ (`details[]` theo trường)                    |
| 404  | `USER_NOT_FOUND`                              | Sai id                                                                                      |
| 409  | `USER_EMAIL_EXISTS`                           | Email đã có tài khoản (`locked: true` nếu tài khoản đó đang khóa → mở khóa thay vì tạo mới) |
| 409  | `CANNOT_LOCK_SELF` · `CANNOT_CHANGE_OWN_ROLE` | Tự khóa / tự đổi vai trò                                                                    |
| 409  | `LAST_ADMIN`                                  | Khóa / hạ vai trò Admin hoạt động cuối cùng                                                 |
| 409  | `ACCOUNT_LOCKED`                              | Gửi mật khẩu mới cho tài khoản đang khóa                                                    |
| 403  | `REAUTH_REQUIRED`                             | Khóa khi chưa nhập lại mật khẩu                                                             |

## 4. Người dùng tự làm – `/api/auth`

| Endpoint                                                                           | Ghi chú                                                                                                                                                                                                   |
| ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/auth/login`                                                             | Header `X-Client: guide-app \| admin-web`, `X-Platform: ios \| android` để ghi thiết bị. Cập nhật `users.last_login_at`. Tài khoản khóa → 401 `ACCOUNT_LOCKED`.                                           |
| `POST /api/auth/change-password` `{ currentPassword, newPassword, logoutOthers? }` | Sai mật khẩu → 400 `WRONG_PASSWORD` (đếm chung `login:fail`); yếu → 400 `WEAK_PASSWORD` (`problems[]`). Quy tắc: `passwordProblems()` trong `@tour/shared`.                                               |
| `POST /api/auth/forgot-password` `{ email }`                                       | **Luôn 202** cùng một câu. Tài khoản đang hoạt động thì gửi email xác nhận (link `APP_WEB_URL/quen-mat-khau/xac-nhan?token=…`, 1 giờ, dùng một lần). Giới hạn 3 lần / giờ / email, 10 lần / 15 phút / IP. |
| `POST /api/auth/forgot-password/confirm` `{ token }`                               | Trang xác nhận gọi khi người dùng bấm nút (POST để trình quét link của hộp thư không tự kích hoạt). Sinh mật khẩu mới, gửi email, đăng xuất mọi thiết bị. Sai / hết hạn / đã dùng → 400 `TOKEN_INVALID`.  |

Mật khẩu cũ vẫn dùng được cho tới khi người dùng bấm xác nhận, nên người lạ gõ email của Guide không làm Guide bị đăng xuất.

## 5. Redis

| Khóa                            | Nội dung                                                                                                             |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `auth:sess:{userId}:<sid>:meta` | Hash `client`, `platform`, `createdAt`, `lastSeenAt` – TTL bằng refresh token; `lastSeenAt` cập nhật mỗi lần refresh |
| `auth:pwreset:<sha256(token)>`  | userId, TTL 1 giờ, `GETDEL` khi xác nhận                                                                             |

## 6. Test

- `test/users.int-spec.ts` – toàn bộ API trên PostgreSQL + Redis thật, email ghi lại bằng `FakeMailService`.
- `src/modules/mail/mail.templates.spec.ts` – mẫu email, chống chèn HTML, quy tắc mật khẩu.
