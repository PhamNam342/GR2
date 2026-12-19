import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Role } from '../../database/entities/role.entity.js';
import { User } from '../../database/entities/user.entity.js';
import { TokenStoreModule } from '../auth/token-store.module.js';
import { UsersController } from './users.controller.js';
import { UsersService } from './users.service.js';

/**
 * Quản lý tài khoản (README cùng thư mục). MailService đến từ MailModule (global).
 * Không import AuthModule để tránh vòng AuthModule ↔ UsersModule: guard chỉ cần
 * JwtService (JwtModule) và TokenStoreService (TokenStoreModule).
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([User, Role]),
    TokenStoreModule,
    JwtModule.register({}),
  ],
  controllers: [UsersController],
  providers: [UsersService],
  exports: [UsersService, TypeOrmModule],
})
export class UsersModule {}
