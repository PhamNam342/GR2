import { ConflictException } from '@nestjs/common';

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
