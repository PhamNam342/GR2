import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { CookieOptions, Request, Response } from 'express';
import { AuthService, IssuedTokens } from './auth.service.js';
import { LoginDto } from './dto/login.dto.js';
import { RefreshTokenDto } from './dto/refresh-token.dto.js';
import { ReauthDto } from './dto/reauth.dto.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import type { JwtPayload } from '../../common/decorators/current-user.decorator.js';
import { RateLimit } from '../../common/rate-limit/rate-limit.decorator.js';
import { parseCookies } from '../../common/utils/cookie.util.js';
import type { SessionDevice } from './token-store.service.js';

/**
 * Thiết bị đăng nhập: Admin Web gửi X-Client: admin-web, app Guide gửi X-Client: guide-app
 * và X-Platform: ios | android (mục "Thiết bị đang đăng nhập" ở trang Tài khoản).
 */
function deviceOf(req: Request): SessionDevice {
  const header = (name: string) =>
    String(req.headers[name] ?? '')
      .trim()
      .toLowerCase();
  const rawClient = header('x-client');
  const client =
    rawClient === 'guide-app' || rawClient === 'admin-web'
      ? rawClient
      : 'unknown';
  const rawPlatform = header('x-platform');
  const platform = /^(ios|android|web)$/.test(rawPlatform)
    ? rawPlatform
    : client === 'admin-web'
      ? 'web'
      : null;
  return { client, platform };
}

/** Cookie chỉ gửi kèm các route auth (README mục 6.4) */
const REFRESH_COOKIE_PATH = '/api/auth';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly configService: ConfigService,
  ) {}

  @RateLimit('login:ip')
  @Post('login')
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.respond(res, await this.authService.login(dto, deviceOf(req)));
  }

  /**
   * Mobile gửi refresh token trong body; Admin Web gửi qua cookie HttpOnly.
   */
  @RateLimit('refresh')
  @Post('refresh')
  async refresh(
    @Body() dto: RefreshTokenDto | undefined,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const token =
      dto?.refreshToken || parseCookies(req.headers.cookie)[this.cookieName];
    try {
      return this.respond(res, await this.authService.refresh(token));
    } catch (err) {
      // Chỉ xóa cookie khi refresh token thực sự không dùng được nữa
      if (err instanceof UnauthorizedException) this.clearRefreshCookie(res);
      throw err;
    }
  }

  @UseGuards(JwtAuthGuard)
  @Post('logout')
  @HttpCode(200)
  async logout(
    @CurrentUser() user: JwtPayload,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.authService.logout(user);
    this.clearRefreshCookie(res);
    return { success: true };
  }

  @UseGuards(JwtAuthGuard)
  @Post('logout-all')
  @HttpCode(200)
  async logoutAll(
    @CurrentUser() user: JwtPayload,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.authService.logoutAll(user);
    this.clearRefreshCookie(res);
    return { success: true };
  }

  @UseGuards(JwtAuthGuard)
  @Post('reauth')
  @HttpCode(200)
  reauth(@CurrentUser() user: JwtPayload, @Body() dto: ReauthDto) {
    return this.authService.reauth(user, dto?.password);
  }

  /** Tự đổi mật khẩu (không bắt buộc) – app: Tôi → Đổi mật khẩu */
  @UseGuards(JwtAuthGuard)
  @Post('change-password')
  @HttpCode(200)
  changePassword(@CurrentUser() user: JwtPayload, @Body() body: unknown) {
    return this.authService.changePassword(user, body);
  }

  /** Quên mật khẩu, bước 1: gửi email xác nhận (luôn 202) */
  @RateLimit('password:forgot')
  @Post('forgot-password')
  @HttpCode(202)
  forgotPassword(@Body() body: unknown) {
    return this.authService.forgotPassword(body);
  }

  /** Quên mật khẩu, bước 2: trang xác nhận gọi kèm token trong link email */
  @RateLimit('password:forgot')
  @Post('forgot-password/confirm')
  @HttpCode(200)
  confirmForgotPassword(@Body() body: unknown) {
    return this.authService.confirmForgotPassword(body);
  }

  @UseGuards(JwtAuthGuard)
  @Get('me')
  getProfile(@CurrentUser() user: JwtPayload) {
    return user;
  }

  private get cookieName(): string {
    return this.configService.get<string>('jwt.refreshCookieName', 'tour_rt');
  }

  private get cookieOptions(): CookieOptions {
    return {
      httpOnly: true,
      secure: this.configService.get<boolean>('app.isProd', false),
      sameSite: 'strict',
      path: REFRESH_COOKIE_PATH,
    };
  }

  /**
   * Admin: refresh token chỉ nằm trong cookie HttpOnly, không trả trong body.
   * Guide (Mobile): trả trong body để app lưu vào SecureStore.
   */
  private respond(res: Response, issued: IssuedTokens) {
    const { refreshTtlSec, refreshToken, ...rest } = issued;
    if (issued.user.role === 'ADMIN') {
      res.cookie(this.cookieName, refreshToken, {
        ...this.cookieOptions,
        maxAge: refreshTtlSec * 1000,
      });
      return rest;
    }
    return { ...rest, refreshToken };
  }

  private clearRefreshCookie(res: Response) {
    res.clearCookie(this.cookieName, this.cookieOptions);
  }
}
