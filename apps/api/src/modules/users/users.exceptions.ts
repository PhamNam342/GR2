import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import type { AccountErrorCode } from '@tour/shared';

/** 409 – vi phạm quy tắc tài khoản (README mục 3) */
export class AccountConflictException extends ConflictException {
  constructor(
    code: AccountErrorCode,
    message: string,
    extra: Record<string, unknown> = {},
  ) {
    super({ statusCode: 409, code, message, ...extra });
  }
}

export class AccountNotFoundException extends NotFoundException {
  constructor() {
    super({
      statusCode: 404,
      code: 'USER_NOT_FOUND',
      message: 'Không tìm thấy tài khoản',
    });
  }
}

/** 400 – dữ liệu gửi lên sai (thiếu tên, email sai dạng…) */
export class AccountInvalidException extends BadRequestException {
  constructor(details: { field: string; message: string }[]) {
    super({
      statusCode: 400,
      code: 'USER_INVALID',
      message: details[0]?.message ?? 'Dữ liệu không hợp lệ',
      details,
    });
  }
}
