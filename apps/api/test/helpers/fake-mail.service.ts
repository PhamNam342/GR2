import type { MailMessage } from '../../src/modules/mail/mail.service.js';

/** Thay MailService trong test: ghi lại email thay vì gửi; fail = true để giả lập SMTP lỗi */
export class FakeMailService {
  readonly sent: MailMessage[] = [];
  fail = false;

  async send(message: MailMessage): Promise<boolean> {
    if (this.fail) return false;
    this.sent.push(message);
    return true;
  }

  /** Email gần nhất gửi tới địa chỉ này */
  lastTo(email: string): MailMessage | undefined {
    return [...this.sent].reverse().find((m) => m.to === email);
  }

  /** Mật khẩu trong email (dòng "Mật khẩu: …" của bản text) */
  passwordIn(message: MailMessage | undefined): string | null {
    return /Mật khẩu: (\S+)/.exec(message?.text ?? '')?.[1] ?? null;
  }

  clear(): void {
    this.sent.length = 0;
    this.fail = false;
  }
}
