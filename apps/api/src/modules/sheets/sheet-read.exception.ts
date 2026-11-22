import { HttpException, HttpStatus } from '@nestjs/common';
import type { SheetReadErrorCode } from '@tour/shared';

/**
 * Không đọc được Sheet (sai link, chưa chia sẻ, Google lỗi...).
 * Mặc định 422; lỗi cấu hình / mạng phía server dùng 503.
 */
export class SheetReadException extends HttpException {
  constructor(
    public readonly code: SheetReadErrorCode,
    message: string,
    status: HttpStatus = HttpStatus.UNPROCESSABLE_ENTITY,
  ) {
    super({ statusCode: status, code, message }, status);
  }
}
