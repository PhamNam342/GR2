import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import type { Response } from 'express';

export class RateLimitExceededException extends HttpException {
  constructor(
    public readonly retryAfterSec: number,
    public readonly limit: number,
  ) {
    super(
      {
        statusCode: HttpStatus.TOO_MANY_REQUESTS,
        error: 'Too Many Requests',
        message: `Quá nhiều yêu cầu, thử lại sau ${retryAfterSec} giây`,
        retryAfterSec,
      },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}

/** Đặt header Retry-After và X-RateLimit-* cho phản hồi 429 */
@Catch(RateLimitExceededException)
export class RateLimitExceptionFilter implements ExceptionFilter {
  catch(exception: RateLimitExceededException, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    res
      .status(HttpStatus.TOO_MANY_REQUESTS)
      .setHeader('Retry-After', String(Math.max(1, exception.retryAfterSec)))
      .setHeader('X-RateLimit-Limit', String(exception.limit))
      .setHeader('X-RateLimit-Remaining', '0')
      .json(exception.getResponse());
  }
}
