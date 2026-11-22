import { createHmac } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { SheetTabValues } from './sheet-writer.js';

type FetchFn = typeof fetch;

/** URL Web app hợp lệ (bỏ qua giá trị mẫu "…/s/.../exec" trong .env.example) */
const WEBAPP_URL_RE =
  /^https:\/\/script\.google\.com\/(a\/[^/]+\/)?macros\/s\/[\w-]{20,}\/exec$/;
export const APPS_SCRIPT_MIN_SECRET = 32;

/** Lỗi khi gọi Apps Script – message đã là tiếng Việt, hiện thẳng cho Admin */
export class AppsScriptError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AppsScriptError';
  }
}

export interface AppsScriptCreateInput {
  /** Khóa chống tạo trùng: script nhớ tripId → Sheet đã tạo */
  tripId: string;
  title: string;
  tabs: SheetTabValues[];
  /** Được quyền chỉnh sửa (Admin, service account) */
  editors: string[];
}

/**
 * Gọi Apps Script web app chạy bằng tài khoản Gmail của chủ script để tạo Google Sheet.
 * Dùng khi không có Shared Drive (service account không có dung lượng Drive riêng).
 *
 * Apps Script không đọc được header của request → chữ ký nằm trong body:
 *   { payload: "<JSON>", signature: hex(HMAC-SHA256(APPS_SCRIPT_SECRET, payload)) }
 * payload có `ts` (ms) – script từ chối request lệch quá 5 phút để chống gửi lại.
 */
@Injectable()
export class AppsScriptClient {
  /** Thay trong test */
  fetchImpl: FetchFn = (...args) => fetch(...args);
  url: string;
  secret: string;
  timeoutMs = 60_000;

  constructor(config: ConfigService) {
    this.url = config.get<string>('sheets.webappUrl', '');
    this.secret = config.get<string>('sheets.appsScriptSecret', '');
  }

  get configured(): boolean {
    return (
      WEBAPP_URL_RE.test(this.url) &&
      this.secret.length >= APPS_SCRIPT_MIN_SECRET
    );
  }

  /** Lý do chưa dùng được (null = đã cấu hình đủ) */
  get configProblem(): string | null {
    if (!this.url || !WEBAPP_URL_RE.test(this.url)) {
      return this.url
        ? 'APPS_SCRIPT_WEBAPP_URL chưa đúng dạng https://script.google.com/macros/s/…/exec'
        : null;
    }
    if (this.secret.length < APPS_SCRIPT_MIN_SECRET) {
      return `APPS_SCRIPT_SECRET phải có ít nhất ${APPS_SCRIPT_MIN_SECRET} ký tự và giống Script property SECRET`;
    }
    return null;
  }

  sign(payload: string): string {
    return createHmac('sha256', this.secret)
      .update(payload, 'utf8')
      .digest('hex');
  }

  async createSpreadsheet(
    input: AppsScriptCreateInput,
  ): Promise<{ spreadsheetId: string; url: string }> {
    const payload = JSON.stringify({
      action: 'createTripSheet',
      ts: Date.now(),
      tripId: input.tripId,
      title: input.title,
      tabs: input.tabs,
      editors: [...new Set(input.editors.filter(Boolean))],
    });
    const body = JSON.stringify({ payload, signature: this.sign(payload) });

    let res: Response;
    try {
      // Web app trả 302 sang script.googleusercontent.com → fetch tự theo (POST đổi thành GET là đúng)
      res = await this.fetchImpl(this.url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body,
        redirect: 'follow',
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (err) {
      const name = (err as Error).name;
      throw new AppsScriptError(
        name === 'TimeoutError' || name === 'AbortError'
          ? 'Apps Script phản hồi quá lâu, thử lại sau'
          : 'Không kết nối được Apps Script',
      );
    }

    const text = await res.text();
    let data: {
      ok?: boolean;
      error?: string;
      spreadsheetId?: string;
      url?: string;
    };
    try {
      data = JSON.parse(text) as typeof data;
    } catch {
      // Trang HTML: chưa Deploy, sai quyền truy cập ("Anyone"), hoặc URL là bản /dev
      throw new AppsScriptError(
        `Apps Script không trả JSON (HTTP ${res.status}). Kiểm tra đã Deploy dạng Web app, "Who has access: Anyone" và URL kết thúc bằng /exec`,
      );
    }
    if (!data.ok || !data.spreadsheetId || !data.url) {
      throw new AppsScriptError(
        `Apps Script báo lỗi: ${data.error ?? 'không rõ'}`,
      );
    }
    return { spreadsheetId: data.spreadsheetId, url: data.url };
  }
}
