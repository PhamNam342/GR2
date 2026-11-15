import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import type { JwtPayload } from '../../common/decorators/current-user.decorator.js';
import { TokenStoreService } from './token-store.service.js';

/**
 * Chạy SAU JwtAuthGuard. Yêu cầu phiên hiện tại vừa gọi POST /auth/reauth.
 * Dùng qua decorator @RequireReauth() (README mục 6.5).
 */
@Injectable()
export class ReauthGuard implements CanActivate {
  constructor(private readonly tokenStore: TokenStoreService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const { user } = context.switchToHttp().getRequest() as {
      user?: JwtPayload;
    };
    if (user && (await this.tokenStore.hasReauth(user.sub, user.sid))) {
      return true;
    }
    throw new ForbiddenException({
      statusCode: 403,
      code: 'REAUTH_REQUIRED',
      message: 'Cần nhập lại mật khẩu để thực hiện thao tác này',
    });
  }
}
