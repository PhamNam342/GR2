import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';

export type RoundConflictCode =
  | 'ROUND_ALREADY_OPEN'
  | 'ROUND_CLOSED'
  | 'ROUND_NOT_OPEN'
  | 'ROUND_ANOTHER_OPEN'
  | 'ROUND_BUSY'
  | 'TRIP_NOT_ACTIVE';

/** 409 – trạng thái Round / Trip không cho thao tác này */
export class RoundConflictException extends ConflictException {
  constructor(
    code: RoundConflictCode,
    message: string,
    extra: Record<string, unknown> = {},
  ) {
    super({ statusCode: 409, code, message, ...extra });
  }
}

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

export function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    value,
  );
}
