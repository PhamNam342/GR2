import { applyDecorators, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../guards/jwt-auth.guard.js';
import { ReauthGuard } from '../../modules/auth/reauth.guard.js';

/**
 * Route nhạy cảm (đóng Round, xóa Trip, đổi vai trò...): cần đăng nhập VÀ vừa xác thực lại.
 * Module dùng decorator này phải import AuthModule.
 */
export const RequireReauth = () =>
  applyDecorators(UseGuards(JwtAuthGuard, ReauthGuard));
