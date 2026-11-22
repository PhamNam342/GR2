import { registerAs } from '@nestjs/config';

export default registerAs('sheets', () => ({
  webhookSecret: process.env.SHEETS_WEBHOOK_SECRET || '',
  /** URL Web app của Apps Script (apps-script/create-trip-sheet/README.md) */
  webappUrl: (process.env.APPS_SCRIPT_WEBAPP_URL || '').trim(),
  /** Khóa HMAC dùng chung giữa API và Apps Script – đặt giống Script property SECRET */
  appsScriptSecret: (process.env.APPS_SCRIPT_SECRET || '').trim(),
}));
