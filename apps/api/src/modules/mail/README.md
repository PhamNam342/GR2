# Module mail – gửi email

`MailService.send()` gửi qua SMTP hoặc chỉ in ra console; **không bao giờ ném lỗi** – trả `false` để nơi gọi báo "gửi email lỗi" cho Admin (`emailSent: false`).

## Cấu hình (.env)

| Biến                                      | Gmail                                                                            |
| ----------------------------------------- | -------------------------------------------------------------------------------- |
| `MAIL_TRANSPORT`                          | `smtp` (gửi thật) hoặc `log` (in ra console – mặc định khi không có `SMTP_HOST`) |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_SECURE` | `smtp.gmail.com` / `465` / `true`                                                |
| `SMTP_USER`                               | địa chỉ Gmail của dự án                                                          |
| `SMTP_PASS`                               | **App Password** 16 ký tự (không phải mật khẩu Gmail)                            |
| `MAIL_FROM`                               | `Tour Attendance <địa-chỉ-gmail>`                                                |
| `APP_WEB_URL`                             | địa chỉ Admin Web, dùng làm link trong email (mặc định `http://localhost:5173`)  |

Tạo App Password: bật **Xác minh 2 bước** cho Gmail → https://myaccount.google.com/apppasswords → đặt tên "Tour Attendance" → chép 16 ký tự vào `SMTP_PASS`. Gmail giới hạn khoảng 500 email/ngày – đủ cho đồ án.

⚠️ Chế độ `log` in cả mật khẩu ra console – chỉ dùng khi dev.

## Mẫu email (`mail.templates.ts`)

| Hàm                         | Khi nào                                                                 |
| --------------------------- | ----------------------------------------------------------------------- |
| `accountCreatedMail`        | Admin tạo tài khoản; tạo Trip tạo Guide mới                             |
| `newPasswordMail`           | Admin "Gửi mật khẩu mới qua email"; người dùng xác nhận "Quên mật khẩu" |
| `forgotPasswordConfirmMail` | Bước 1 "Quên mật khẩu" – chỉ có link xác nhận, chưa có mật khẩu         |

Mỗi email có bản text (dòng `Mật khẩu: …`) và bản HTML; mọi giá trị người dùng nhập đều được escape.
