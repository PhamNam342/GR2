import { registerAs } from '@nestjs/config';

export default registerAs('sheets', () => ({
  webhookSecret: process.env.SHEETS_WEBHOOK_SECRET || '',
  webappUrl: process.env.APPS_SCRIPT_WEBAPP_URL || '',
}));
