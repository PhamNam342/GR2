# Module buses – danh mục xe và ảnh xe

Xe (`buses`) được tạo khi tạo Trip và dùng lại giữa các Trip theo biển số. Ảnh xe gắn với **xe** (cột `buses.image_url`), nên mọi Trip có xe đó đều thấy cùng một ảnh: trang chi tiết Trip trên web, màn chi tiết chuyến trên app Guide.

## API (chỉ Admin)

| Method | Đường dẫn | Mô tả |
| --- | --- | --- |
| GET | `/api/buses?q=` | Danh sách xe + các Trip đã dùng xe (mới nhất trước) + thống kê. `q` tìm theo biển số, mã xe trong Trip (BUS01), mã Trip |
| GET | `/api/buses/:busId` | Một xe |
| POST | `/api/buses/:busId/image` | `multipart/form-data`, trường `image`. JPG / PNG / WebP, tối đa 5 MB (quá → 413) |
| DELETE | `/api/buses/:busId/image` | Xóa ảnh |

`GET /api/trips/:id` (module rounds) trả thêm `busId`, `imageUrl` cho từng xe.

## Lưu ảnh: Cloudinary hoặc đĩa

Định dạng nhận theo **nội dung file** (magic bytes, `bus-image.ts`), không tin Content-Type hay tên file: SVG / HTML đổi đuôi thành `.png` bị từ chối. Sau đó ảnh được lưu ở một trong hai nơi (`image-storage.ts`):

| | Cloudinary (khi deploy) | Đĩa (dev, không cần tài khoản) |
| --- | --- | --- |
| Bật khi | có `CLOUDINARY_URL` (hoặc đủ `CLOUDINARY_CLOUD_NAME` / `_API_KEY` / `_API_SECRET`) | không có khóa Cloudinary |
| `image_url` | `https://res.cloudinary.com/<cloud>/image/upload/v…/<CLOUDINARY_FOLDER>/<busId>-<ngẫu nhiên>.<đuôi>` | `/api/uploads/buses/<busId>-<ngẫu nhiên>.<đuôi>` |
| Ảnh lớn | thu nhỏ khi lưu, rộng tối đa `CLOUDINARY_MAX_WIDTH` (1600) | giữ nguyên |
| Nhiều bản API | không cần gì thêm | phải dùng chung `UPLOAD_DIR` (volume `uploads_data` trong `docker-compose.scale.yml`) |

- Ép một nơi bằng `IMAGE_STORAGE=local|cloudinary` (`cloudinary` mà thiếu khóa → API không khởi động).
- Cloudinary gọi bằng REST API (không cần SDK), ký tham số SHA-1 với API secret. Lỗi mạng / Cloudinary từ chối → 503 `IMAGE_STORAGE_FAILED`, ảnh đang có giữ nguyên.
- Đổi / xóa ảnh thì xóa ảnh cũ, dù ảnh cũ ở đĩa hay Cloudinary (chuyển từ đĩa sang Cloudinary vẫn dọn được).
- Web và app dùng bản thu nhỏ của Cloudinary bằng cách chèn biến đổi vào URL (`c_fill,w_480,h_360,f_auto,q_auto`).
- Ảnh trên đĩa phục vụ tĩnh tại `/api/uploads/` (`app.setup.ts`): `Cache-Control: immutable` 30 ngày, `X-Content-Type-Options: nosniff`. Nginx cho body tối đa 6 MB ở `/api/`.

## Kiểm thử

- `bus-image.spec.ts`: nhận diện JPEG / PNG / WebP, từ chối SVG, GIF, WAV.
- `image-storage.spec.ts`: chữ ký Cloudinary đúng ví dụ trong tài liệu; gửi upload / destroy; lỗi → 503; chỉ xóa ảnh của đúng cloud + thư mục.
- `test/buses.int-spec.ts`: danh sách + tìm kiếm + quyền; tải ảnh → file + URL + header; đổi ảnh xóa file cũ; xóa ảnh; từ chối không phải ảnh, thiếu file, quá 5 MB, xe không tồn tại, Guide; đường dẫn vượt thư mục. Thêm một bộ chạy với Cloudinary giả lập: lưu `secure_url`, đổi ảnh gọi destroy ảnh cũ, Cloudinary lỗi → 503 và ảnh cũ giữ nguyên.
