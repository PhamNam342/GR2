import { ForbiddenException, NotFoundException } from '@nestjs/common';

/*
 * Lỗi truy cập dùng chung cho rounds, trips (xem Trip) và attendance.
 * Giữ nguyên mã ROUND_NOT_FOUND / ROUND_FORBIDDEN để không đổi hợp đồng API
 * (README module rounds, mục 2).
 */

export class RoundNotFoundException extends NotFoundException {
  constructor() {
    super({
      statusCode: 404,
      code: 'ROUND_NOT_FOUND',
      message: 'Không tìm thấy Round',
    });
  }
}

/** 403 – Guide không thuộc Trip này */
export class RoundForbiddenException extends ForbiddenException {
  constructor() {
    super({
      statusCode: 403,
      code: 'ROUND_FORBIDDEN',
      message: 'Bạn không được phân công trong Trip này',
    });
  }
}
