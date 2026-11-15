import { Module } from '@nestjs/common';
import { TokenStoreService } from './token-store.service.js';

/**
 * Tách riêng để UsersModule dùng được (thu hồi phiên khi đổi mật khẩu, khóa tài khoản)
 * mà không tạo vòng phụ thuộc AuthModule ↔ UsersModule.
 */
@Module({
  providers: [TokenStoreService],
  exports: [TokenStoreService],
})
export class TokenStoreModule {}
