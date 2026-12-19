import { registerAs } from '@nestjs/config';

export type MailTransportKind = 'smtp' | 'log';

export interface MailConfig {
  transport: MailTransportKind;
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
  /** Admin Web – link trong email trỏ về đây */
  webUrl: string;
}

/**
 * Gửi email (modules/mail/README.md). Không khai báo SMTP_HOST → chỉ in email ra console.
 * Gmail: SMTP_HOST=smtp.gmail.com, SMTP_PORT=465, SMTP_PASS = App Password 16 ký tự.
 */
export default registerAs('mail', (): MailConfig => {
  const env = process.env;
  const host = (env.SMTP_HOST ?? '').trim();
  const transport: MailTransportKind =
    (env.MAIL_TRANSPORT ?? (host ? 'smtp' : 'log')).trim().toLowerCase() ===
    'smtp'
      ? 'smtp'
      : 'log';
  const port = Number(env.SMTP_PORT ?? 465);
  const user = (env.SMTP_USER ?? '').trim();
  return {
    transport,
    host,
    port,
    secure: (env.SMTP_SECURE ?? String(port === 465)).trim() === 'true',
    user,
    // Google hiển thị App Password có dấu cách – bỏ đi cho chắc
    pass: (env.SMTP_PASS ?? '').replace(/\s+/g, ''),
    from:
      (env.MAIL_FROM ?? '').trim() ||
      `Tour Attendance <${user || 'no-reply@localhost'}>`,
    webUrl: (env.APP_WEB_URL ?? 'http://localhost:5173')
      .trim()
      .replace(/\/+$/, ''),
  };
});
