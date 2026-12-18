import { BadRequestException, NotFoundException } from '@nestjs/common';

export class BusNotFoundException extends NotFoundException {
  constructor() {
    super({
      statusCode: 404,
      code: 'BUS_NOT_FOUND',
      message: 'Không tìm thấy xe',
    });
  }
}

export type BusImageErrorCode = 'BUS_IMAGE_MISSING' | 'BUS_IMAGE_TYPE';

export class BusImageInvalidException extends BadRequestException {
  constructor(code: BusImageErrorCode, message: string) {
    super({ statusCode: 400, code, message });
  }
}
