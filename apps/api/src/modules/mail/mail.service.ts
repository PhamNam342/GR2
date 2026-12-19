import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Transporter } from 'nodemailer';
import type { MailConfig } from '../../config/mail.config.js';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

/**
 * Gửi email qua SMTP (Gmail) hoặc in ra console (MAIL_TRANSPORT=log).
 * Không bao giờ ném lỗi: trả false để nơi gọi báo "gửi email lỗi" cho Admin.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private transporter: Promise<Transporter> | null = null;

  constructor(private readonly configService: ConfigService) {}

  private get config(): MailConfig {
    return this.configService.get<MailConfig>('mail') as MailConfig;
  }

  async send(message: MailMessage): Promise<boolean> {
    const config = this.config;
    if (config.transport === 'log') {
      this.logger.log(
        `[email – chưa cấu hình SMTP, chỉ in ra đây] Tới: ${message.to} | ${message.subject}\n${message.text}`,
      );
      return true;
    }
    try {
      const transporter = await this.getTransporter(config);
      await transporter.sendMail({
        from: config.from,
        to: message.to,
        subject: message.subject,
        text: message.text,
        html: message.html,
      });
      return true;
    } catch (err) {
      this.logger.error(
        `Gửi email tới ${message.to} thất bại: ${(err as Error).message}`,
      );
      return false;
    }
  }

  private getTransporter(config: MailConfig): Promise<Transporter> {
    this.transporter ??= import('nodemailer').then((nodemailer) =>
      nodemailer.createTransport({
        host: config.host,
        port: config.port,
        secure: config.secure,
        auth: { user: config.user, pass: config.pass },
      }),
    );
    return this.transporter;
  }
}
