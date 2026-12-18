import {
  BadRequestException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { passwordProblems, type AccountRole } from '@tour/shared';
import { generatePassword } from '../../common/utils/generated-password.util.js';
import type { MailConfig } from '../../config/mail.config.js';
import { MailService } from '../mail/mail.service.js';
import {
  forgotPasswordConfirmMail,
  newPasswordMail,
} from '../mail/mail.templates.js';
import { PasswordUtil } from '../../common/utils/password.util.js';
import { RateLimitExceededException } from '../../common/rate-limit/rate-limit.exception.js';
import { RateLimitService } from '../../common/rate-limit/rate-limit.service.js';
import type { JwtPayload } from '../../common/decorators/current-user.decorator.js';
import { UsersService } from '../users/users.service.js';
import { LoginDto } from './dto/login.dto.js';
import {
  TokenStoreService,
  type SessionDevice,
} from './token-store.service.js';

interface TokenUser {
  userId: string;
  email: string;
  fullName: string;
  isActive?: boolean;
  role?: { code: string };
}

export interface IssuedTokens {
  accessToken: string;
  refreshToken: string;
  /** thời hạn refresh token (giây) – controller dùng để đặt cookie cho Admin */
  refreshTtlSec: number;
  user: {
    userId: string;
    email: string;
    fullName: string;
    role: string;
  };
}

/** Link xác nhận "Quên mật khẩu" hết hạn sau 1 giờ */
const PASSWORD_RESET_TTL_SEC = 3600;

// Băm giả để thời gian phản hồi khi email không tồn tại gần bằng khi sai mật khẩu
const DUMMY_HASH = PasswordUtil.hash('timing-equalizer');

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly tokenStore: TokenStoreService,
    private readonly rateLimit: RateLimitService,
    private readonly mail: MailService,
  ) {}

  /**
   * Đăng nhập bằng email & mật khẩu, tạo một phiên mới (sid) cho thiết bị này
   */
  async login(
    dto: LoginDto | undefined,
    device?: SessionDevice,
  ): Promise<IssuedTokens> {
    const email = (dto?.email ?? '').trim().toLowerCase();
    const password = dto?.password ?? '';
    if (!email || !password) {
      throw new BadRequestException('Thiếu email hoặc mật khẩu');
    }

    await this.assertNotLockedOut(email);

    const user = await this.usersService.findByEmail(email, true);
    const ok = this.verifyPassword(password, user?.passwordHash);
    if (!user || !ok) {
      await this.rateLimit.consume('login:fail', email);
      throw new UnauthorizedException('Email hoặc mật khẩu không chính xác');
    }

    // Kiểm tra sau mật khẩu để không lộ tài khoản bị khóa cho người không biết mật khẩu
    if (!user.isActive) {
      throw new UnauthorizedException({
        statusCode: 401,
        code: 'ACCOUNT_LOCKED',
        message: 'Tài khoản của bạn đã bị khóa. Liên hệ Admin để mở khóa.',
      });
    }

    await this.rateLimit.reset('login:fail', email);
    const issued = await this.issueSession(user, device);
    await this.usersService.touchLastLogin(user.userId);
    return issued;
  }

  /**
   * Làm mới cặp token, xoay vòng refresh token (README mục 4.3, 5)
   */
  async refresh(refreshToken: string | undefined): Promise<IssuedTokens> {
    if (!refreshToken) {
      throw new UnauthorizedException('Thiếu refresh token');
    }

    let decoded: { sub: string; sid?: string; jti?: string };
    try {
      decoded = await this.jwtService.verifyAsync(refreshToken, {
        secret: this.configService.get<string>('jwt.refreshSecret'),
      });
    } catch {
      throw new UnauthorizedException(
        'Refresh token không hợp lệ hoặc đã hết hạn',
      );
    }

    const { sub, sid, jti } = decoded;
    if (!sid || !jti) {
      throw new UnauthorizedException(
        'Refresh token phiên bản cũ, vui lòng đăng nhập lại',
      );
    }

    const user = await this.usersService.findById(sub).catch(() => null);
    if (!user || !user.isActive) {
      await this.tokenStore.revokeSession(sub, sid);
      throw new UnauthorizedException('Tài khoản không còn hoạt động');
    }

    const { issued, refreshJti } = await this.signPair(user, sid);
    const result = await this.tokenStore.rotate({
      userId: sub,
      sid,
      oldJti: jti,
      newJti: refreshJti,
      refreshTtlSec: issued.refreshTtlSec,
      issued,
    });

    switch (result.status) {
      case 'OK':
        await this.tokenStore.touchSession(sub, sid, issued.refreshTtlSec);
        return issued;
      case 'GRACE':
        return result.issued;
      case 'REUSE_DETECTED':
        this.logger.warn(
          `Phát hiện refresh token bị dùng lại: user=${sub} sid=${sid}. Đã hủy phiên.`,
        );
        throw new UnauthorizedException(
          'Phát hiện phiên đăng nhập bất thường, vui lòng đăng nhập lại',
        );
      default:
        throw new UnauthorizedException('Phiên đăng nhập đã kết thúc');
    }
  }

  /** Đăng xuất thiết bị hiện tại */
  async logout(user: JwtPayload): Promise<void> {
    await this.tokenStore.blacklistAccess(user.jti, user.exp);
    await this.tokenStore.revokeSession(user.sub, user.sid);
  }

  /** Đăng xuất mọi thiết bị */
  async logoutAll(user: JwtPayload): Promise<void> {
    await this.tokenStore.blacklistAccess(user.jti, user.exp);
    await this.tokenStore.revokeAllForUser(user.sub);
  }

  /**
   * Xác thực lại bằng mật khẩu trước thao tác nhạy cảm (README mục 6.5).
   * Đếm sai chung với login:fail để không dùng được endpoint này dò mật khẩu.
   */
  async reauth(user: JwtPayload, password: string | undefined) {
    if (!password) {
      throw new BadRequestException('Thiếu mật khẩu');
    }
    const email = user.email.toLowerCase();
    await this.assertNotLockedOut(email);

    const record = await this.usersService.findByEmail(email, true);
    if (!record || !this.verifyPassword(password, record.passwordHash)) {
      await this.rateLimit.consume('login:fail', email);
      throw new UnauthorizedException('Mật khẩu không chính xác');
    }

    await this.rateLimit.reset('login:fail', email);
    const ttlSec = this.configService.get<number>('jwt.reauthTtlSec', 300);
    await this.tokenStore.markReauth(user.sub, user.sid, ttlSec);
    return { reauthenticated: true, expiresInSec: ttlSec };
  }

  /* ------------------------------------------------------------------ */
  /* Mật khẩu: tự đổi, quên mật khẩu (modules/users/README.md mục 4)     */
  /* ------------------------------------------------------------------ */

  /**
   * Người dùng tự đổi mật khẩu (không bắt buộc). Sai mật khẩu hiện tại đếm chung login:fail.
   * logoutOthers: các thiết bị khác mất refresh token, thiết bị này vẫn đăng nhập.
   */
  async changePassword(user: JwtPayload, body: unknown) {
    const b = (typeof body === 'object' && body !== null ? body : {}) as {
      currentPassword?: unknown;
      newPassword?: unknown;
      logoutOthers?: unknown;
    };
    const current =
      typeof b.currentPassword === 'string' ? b.currentPassword : '';
    const next = typeof b.newPassword === 'string' ? b.newPassword : '';
    if (!current || !next) {
      throw new BadRequestException(
        'Thiếu mật khẩu hiện tại hoặc mật khẩu mới',
      );
    }

    const email = user.email.toLowerCase();
    await this.assertNotLockedOut(email);
    const record = await this.usersService.findByEmail(email, true);
    if (!record || !this.verifyPassword(current, record.passwordHash)) {
      await this.rateLimit.consume('login:fail', email);
      // 400 (không phải 401) để app không hiểu nhầm là hết phiên đăng nhập
      throw new BadRequestException({
        statusCode: 400,
        code: 'WRONG_PASSWORD',
        message: 'Mật khẩu hiện tại không đúng',
      });
    }
    await this.rateLimit.reset('login:fail', email);

    const problems = passwordProblems(next, { current, email });
    if (problems.length) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'WEAK_PASSWORD',
        message: `Mật khẩu mới chưa đạt: ${problems.join(', ').toLowerCase()}`,
        problems,
      });
    }

    await this.usersService.setPassword(record.userId, next);
    const loggedOutDevices =
      b.logoutOthers === true
        ? await this.tokenStore.revokeOtherSessions(record.userId, user.sid)
        : 0;
    return { success: true, loggedOutDevices };
  }

  /**
   * Bước 1 "Quên mật khẩu": gửi email xác nhận, CHƯA đổi gì. Luôn trả cùng một câu,
   * dù email có tồn tại hay không, để không lộ ai có tài khoản.
   */
  async forgotPassword(body: unknown): Promise<{ message: string }> {
    const message =
      'Nếu email này có trong hệ thống, bạn sẽ nhận được email trong vài phút.';
    const raw = (body as { email?: unknown } | null)?.email;
    const email = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
    if (!email) throw new BadRequestException('Nhập email đăng nhập');

    const quota = await this.rateLimit.consume('password:forgot-email', email);
    if (!quota.allowed) return { message };

    const user = await this.usersService.findByEmail(email);
    if (!user || !user.isActive) return { message };

    const token = randomBytes(32).toString('base64url');
    await this.tokenStore.savePasswordResetToken(
      sha256(token),
      user.userId,
      PASSWORD_RESET_TTL_SEC,
    );
    await this.mail.send(
      forgotPasswordConfirmMail({
        to: user.email,
        fullName: user.fullName,
        link: `${this.webUrl}/quen-mat-khau/xac-nhan?token=${token}`,
        expiresInMin: PASSWORD_RESET_TTL_SEC / 60,
      }),
    );
    return { message };
  }

  /**
   * Bước 2: người dùng bấm "Gửi mật khẩu mới cho tôi" trên trang mở từ email.
   * Là POST (không phải GET) để trình quét link của hộp thư không tự kích hoạt.
   */
  async confirmForgotPassword(body: unknown): Promise<{ emailSent: boolean }> {
    const raw = (body as { token?: unknown } | null)?.token;
    const token = typeof raw === 'string' ? raw.trim() : '';
    const invalid = new BadRequestException({
      statusCode: 400,
      code: 'TOKEN_INVALID',
      message:
        'Đường dẫn đã hết hạn hoặc đã được dùng. Hãy yêu cầu “Quên mật khẩu” lại.',
    });
    if (!token || token.length > 200) throw invalid;

    const userId = await this.tokenStore.takePasswordResetToken(sha256(token));
    if (!userId) throw invalid;
    const user = await this.usersService.findById(userId).catch(() => null);
    if (!user || !user.isActive) throw invalid;

    const password = generatePassword();
    await this.usersService.setPassword(userId, password);
    await this.tokenStore.revokeAllForUser(userId);
    const emailSent = await this.mail.send(
      newPasswordMail({
        to: user.email,
        fullName: user.fullName,
        role: (user.role?.code ?? 'GUIDE') as AccountRole,
        password,
        reason: 'forgot',
        webUrl: this.webUrl,
      }),
    );
    return { emailSent };
  }

  private get webUrl(): string {
    return (
      this.configService.get<MailConfig>('mail')?.webUrl ??
      'http://localhost:5173'
    );
  }

  /** Thời hạn refresh token theo vai trò (README mục 6.2) */
  refreshTtlFor(role: string): number {
    return role === 'ADMIN'
      ? this.configService.get<number>('jwt.refreshTtlAdminSec', 12 * 3600)
      : this.configService.get<number>('jwt.refreshTtlGuideSec', 7 * 86400);
  }

  private async issueSession(
    user: TokenUser,
    device?: SessionDevice,
  ): Promise<IssuedTokens> {
    const sid = randomUUID();
    const { issued, refreshJti } = await this.signPair(user, sid);
    await this.tokenStore.createSession(
      user.userId,
      sid,
      refreshJti,
      issued.refreshTtlSec,
      device,
    );
    return issued;
  }

  /**
   * Ký cặp Access Token và Refresh Token, mỗi token có jti riêng
   */
  private async signPair(
    user: TokenUser,
    sid: string,
  ): Promise<{ issued: IssuedTokens; refreshJti: string }> {
    const role = user.role?.code || 'GUIDE';
    const refreshTtlSec = this.refreshTtlFor(role);
    const refreshJti = randomUUID();

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(
        {
          sub: user.userId,
          email: user.email,
          fullName: user.fullName,
          role,
          sid,
          jti: randomUUID(),
          ts: Date.now(),
        },
        {
          secret: this.configService.get<string>('jwt.accessSecret'),
          expiresIn: this.configService.get<number>('jwt.accessTtlSec', 900),
        },
      ),
      this.jwtService.signAsync(
        { sub: user.userId, sid, jti: refreshJti },
        {
          secret: this.configService.get<string>('jwt.refreshSecret'),
          expiresIn: refreshTtlSec,
        },
      ),
    ]);

    return {
      refreshJti,
      issued: {
        accessToken,
        refreshToken,
        refreshTtlSec,
        user: {
          userId: user.userId,
          email: user.email,
          fullName: user.fullName,
          role,
        },
      },
    };
  }

  private async assertNotLockedOut(email: string): Promise<void> {
    const status = await this.rateLimit.peek('login:fail', email);
    if (!status.allowed) {
      throw new RateLimitExceededException(status.retryAfterSec, status.limit);
    }
  }

  private verifyPassword(password: string, hash: string | undefined): boolean {
    try {
      return PasswordUtil.verify(password, hash ?? DUMMY_HASH) && Boolean(hash);
    } catch {
      return false;
    }
  }
}

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}
