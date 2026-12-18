import { Global, Module } from '@nestjs/common';
import { MailService } from './mail.service.js';

/** Global: users, auth, trips đều gửi email mật khẩu */
@Global()
@Module({
  providers: [MailService],
  exports: [MailService],
})
export class MailModule {}
