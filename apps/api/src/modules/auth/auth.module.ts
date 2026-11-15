import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { UsersModule } from '../users/users.module.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../common/guards/roles.guard.js';
import { ReauthGuard } from './reauth.guard.js';
import { TokenStoreModule } from './token-store.module.js';

@Module({
  imports: [UsersModule, TokenStoreModule, JwtModule.register({})],
  controllers: [AuthController],
  providers: [AuthService, JwtAuthGuard, RolesGuard, ReauthGuard],
  exports: [
    AuthService,
    JwtAuthGuard,
    RolesGuard,
    ReauthGuard,
    JwtModule,
    TokenStoreModule,
  ],
})
export class AuthModule {}
