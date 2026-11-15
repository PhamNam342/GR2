import {
  CanActivate,
  ExecutionContext,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import type { JwtPayload } from '../decorators/current-user.decorator.js';
import { TokenStoreService } from '../../modules/auth/token-store.service.js';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  private readonly logger = new Logger(JwtAuthGuard.name);

  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly tokenStore: TokenStoreService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const token = this.extractTokenFromHeader(request);

    if (!token) {
      throw new UnauthorizedException('Thiếu Bearer Token xác thực');
    }

    let payload: JwtPayload;
    try {
      const secret = this.configService.get<string>('jwt.accessSecret');
      payload = await this.jwtService.verifyAsync<JwtPayload>(token, {
        secret,
      });
    } catch {
      throw new UnauthorizedException('Token không hợp lệ hoặc đã hết hạn');
    }

    // Token cấp trước khi có cơ chế thu hồi không có jti/sid → bắt đăng nhập lại
    if (!payload.jti || !payload.sid) {
      throw new UnauthorizedException(
        'Token phiên bản cũ, vui lòng đăng nhập lại',
      );
    }

    let revoked: boolean;
    try {
      revoked = await this.tokenStore.isAccessRevoked(payload);
    } catch (err) {
      this.logger.error(
        `Không kiểm tra được blacklist: ${(err as Error).message}`,
      );
      throw new ServiceUnavailableException(
        'Hệ thống xác thực tạm thời gián đoạn',
      );
    }
    if (revoked) {
      throw new UnauthorizedException('Phiên đăng nhập đã bị thu hồi');
    }

    (request as unknown as { user: JwtPayload }).user = payload;
    return true;
  }

  private extractTokenFromHeader(request: Request): string | undefined {
    const [type, token] = request.headers.authorization?.split(' ') ?? [];
    return type === 'Bearer' ? token : undefined;
  }
}
