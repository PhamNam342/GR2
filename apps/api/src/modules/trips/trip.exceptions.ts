import {
  BadRequestException,
  ConflictException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { SheetIssue } from '@tour/shared';
import { sortIssues } from '../sheets/sheet-validator.js';

/** 422 – dữ liệu còn lỗi nghiệp vụ; body có danh sách issue để hiển thị như bước 2a */
export class TripInvalidException extends UnprocessableEntityException {
  constructor(issues: SheetIssue[]) {
    const sorted = sortIssues(issues);
    const errors = sorted.filter((i) => i.severity === 'ERROR').length;
    super({
      statusCode: 422,
      code: 'TRIP_INVALID',
      message: `Dữ liệu còn ${errors} lỗi, chưa tạo được Trip`,
      issues: sorted,
    });
  }
}

/** 400 – body sai hình dạng (thiếu trường, sai kiểu) */
export class TripBodyInvalidException extends BadRequestException {
  constructor(details: { path: string; message: string }[]) {
    super({
      statusCode: 400,
      code: 'TRIP_BODY_INVALID',
      message: 'Dữ liệu gửi lên không đúng định dạng',
      details,
    });
  }
}

export type TripConflictCode =
  'TRIP_NOT_DRAFT' | 'TRIP_NOT_READY' | 'TRIP_REQUEST_IN_PROGRESS';

export class TripConflictException extends ConflictException {
  constructor(code: TripConflictCode, message: string) {
    super({ statusCode: 409, code, message });
  }
}
