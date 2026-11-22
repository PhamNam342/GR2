import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { UsersModule } from '../users/users.module.js';
import { AppsScriptClient } from './apps-script.client.js';
import { GoogleSheetsClient } from './google-sheets.client.js';
import { SheetsController } from './sheets.controller.js';
import { SheetsService } from './sheets.service.js';

@Module({
  imports: [AuthModule, UsersModule],
  controllers: [SheetsController],
  providers: [GoogleSheetsClient, AppsScriptClient, SheetsService],
  exports: [GoogleSheetsClient, AppsScriptClient, SheetsService],
})
export class SheetsModule {}
