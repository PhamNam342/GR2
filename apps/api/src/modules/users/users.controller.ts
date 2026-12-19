import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import type {
  AccountDetail,
  AccountListResponse,
  AccountSession,
  CreateAccountResponse,
  LockAccountResponse,
  ResetPasswordResponse,
} from '@tour/shared';
import {
  CurrentUser,
  type JwtPayload,
} from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../common/guards/roles.guard.js';
import { ReauthGuard } from '../auth/reauth.guard.js';
import {
  UsersService,
  type AccountActor,
  type ListAccountsQuery,
} from './users.service.js';

const actorOf = (user: JwtPayload): AccountActor => ({
  userId: user.sub,
  fullName: user.fullName,
});

/** Quản lý tài khoản – chỉ Admin (README cùng thư mục) */
@Controller('users')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  list(
    @Query() query: ListAccountsQuery,
    @CurrentUser() user: JwtPayload,
  ): Promise<AccountListResponse> {
    return this.users.list(query, actorOf(user));
  }

  @Get(':id')
  detail(
    @Param('id') id: string,
    @CurrentUser() user: JwtPayload,
  ): Promise<AccountDetail> {
    return this.users.detail(id, actorOf(user));
  }

  @Post()
  create(
    @Body() body: unknown,
    @CurrentUser() user: JwtPayload,
  ): Promise<CreateAccountResponse> {
    return this.users.create(body, actorOf(user));
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentUser() user: JwtPayload,
  ): Promise<AccountDetail> {
    return this.users.update(id, body, actorOf(user));
  }

  /** Khóa: phải vừa nhập lại mật khẩu (POST /api/auth/reauth) */
  @Post(':id/lock')
  @UseGuards(ReauthGuard)
  @HttpCode(200)
  lock(
    @Param('id') id: string,
    @CurrentUser() user: JwtPayload,
  ): Promise<LockAccountResponse> {
    return this.users.lock(id, actorOf(user));
  }

  @Post(':id/unlock')
  @HttpCode(200)
  unlock(
    @Param('id') id: string,
    @CurrentUser() user: JwtPayload,
  ): Promise<AccountDetail> {
    return this.users.unlock(id, actorOf(user));
  }

  @Post(':id/reset-password')
  @HttpCode(200)
  resetPassword(
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<ResetPasswordResponse> {
    return this.users.resetPassword(id, body);
  }

  @Get(':id/sessions')
  sessions(@Param('id') id: string): Promise<AccountSession[]> {
    return this.users.sessions(id);
  }

  @Delete(':id/sessions/:sid')
  @HttpCode(204)
  async revokeSession(
    @Param('id') id: string,
    @Param('sid') sid: string,
  ): Promise<void> {
    await this.users.revokeSession(id, sid);
  }

  @Post(':id/sessions/revoke-all')
  @HttpCode(204)
  async revokeAllSessions(@Param('id') id: string): Promise<void> {
    await this.users.revokeAllSessions(id);
  }
}
