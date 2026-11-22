import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createSign } from 'node:crypto';
import type { SheetReadErrorCode } from '@tour/shared';
import { SheetReadException } from './sheet-read.exception.js';
import { sameName } from './sheet-text.util.js';

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SHEETS_API = 'https://sheets.googleapis.com/v4/spreadsheets';
const DRIVE_API = 'https://www.googleapis.com/drive/v3/files';
const SCOPE = 'https://www.googleapis.com/auth/spreadsheets.readonly';
/** Tạo Sheet cho Trip nhập thủ công: chỉ được đụng vào file do chính service account tạo */
const WRITE_SCOPE =
  'https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive.file';

export interface RawSpreadsheet {
  spreadsheetId: string;
  title: string;
  /** Tên tất cả các tab có trong file */
  tabTitles: string[];
  /** Giá trị từng tab được yêu cầu (theo tên tab thật trong file) */
  values: Record<string, string[][]>;
}

type FetchFn = typeof fetch;

/** Lỗi khi tạo / ghi Sheet (khác lỗi đọc Sheet – không phải lỗi của Admin) */
export class GoogleWriteError extends Error {
  constructor(
    readonly status: number,
    readonly googleMessage: string,
  ) {
    super(googleMessage);
    this.name = 'GoogleWriteError';
  }
}

/**
 * Đọc Google Sheet bằng service account (README mục 3, 5).
 * Tự ký JWT RS256 bằng node:crypto để đổi lấy access token – không cần thư viện googleapis.
 */
@Injectable()
export class GoogleSheetsClient {
  private readonly logger = new Logger(GoogleSheetsClient.name);
  /** Access token theo scope (đọc / ghi dùng token khác nhau) */
  private readonly cachedTokens = new Map<
    string,
    { value: string; expiresAt: number }
  >();

  /** Cho phép test thay bằng fetch giả */
  fetchImpl: FetchFn = (...args) => fetch(...args);

  constructor(private readonly configService: ConfigService) {}

  get serviceAccountEmail(): string {
    return this.configService.get<string>('google.serviceAccountEmail', '');
  }

  /**
   * Đọc metadata rồi đọc các tab cần (khớp tên không phân biệt hoa thường, dấu)
   * trong MỘT request batchGet.
   */
  async readSpreadsheet(
    spreadsheetId: string,
    wantedTabs: string[],
  ): Promise<RawSpreadsheet> {
    const token = await this.getAccessToken();

    const meta = await this.getJson<{
      properties?: { title?: string };
      sheets?: Array<{ properties?: { title?: string } }>;
    }>(
      `${SHEETS_API}/${encodeURIComponent(spreadsheetId)}?fields=properties.title,sheets.properties.title`,
      token,
    );
    const tabTitles = (meta.sheets ?? [])
      .map((s) => s.properties?.title)
      .filter((t): t is string => typeof t === 'string');

    const matched = wantedTabs
      .map((wanted) => tabTitles.find((t) => sameName(t, wanted)))
      .filter((t): t is string => Boolean(t));

    const values: Record<string, string[][]> = {};
    if (matched.length > 0) {
      const query = new URLSearchParams({
        valueRenderOption: 'FORMATTED_VALUE',
      });
      // Tên tab có khoảng trắng / dấu phải đặt trong nháy đơn theo cú pháp A1
      for (const title of matched)
        query.append('ranges', `'${title.replace(/'/g, "''")}'`);
      const batch = await this.getJson<{
        valueRanges?: Array<{ values?: unknown[][] }>;
      }>(
        `${SHEETS_API}/${encodeURIComponent(spreadsheetId)}/values:batchGet?${query.toString()}`,
        token,
      );
      matched.forEach((title, index) => {
        const rows = batch.valueRanges?.[index]?.values ?? [];
        values[title] = rows.map((row) =>
          row.map((cell) => (cell == null ? '' : String(cell))),
        );
      });
    }

    return {
      spreadsheetId,
      title: meta.properties?.title ?? '',
      tabTitles,
      values,
    };
  }

  /**
   * Tạo Google Sheet mới cho Trip nhập thủ công (README module trips mục 6).
   *
   * - Có `folderId` (thư mục trong Shared Drive): tạo file bằng Drive API trong thư mục đó.
   *   Service account không có dung lượng My Drive riêng nên đây là cách khuyến nghị.
   * - Không có `folderId`: tạo bằng Sheets API (file nằm trong My Drive của service account –
   *   Google có thể từ chối vì hết dung lượng, khi đó lỗi được trả về để Admin cấu hình thư mục).
   * - Đổi tên tab đầu, thêm các tab còn lại, ghi dữ liệu (RAW để giữ số 0 đầu SĐT), in đậm dòng tiêu đề.
   * - `shareWith`: cấp quyền chỉnh sửa cho email Admin (lỗi chia sẻ chỉ ghi log, không làm hỏng việc tạo).
   */
  async createSpreadsheet(input: {
    title: string;
    tabs: Array<{ title: string; values: string[][] }>;
    folderId?: string;
    shareWith?: string;
  }): Promise<{ spreadsheetId: string; url: string }> {
    if (input.tabs.length === 0) throw new Error('Cần ít nhất một tab');
    const token = await this.getAccessToken(WRITE_SCOPE);

    let spreadsheetId: string;
    if (input.folderId) {
      const file = await this.sendJson<{ id?: string }>(
        `${DRIVE_API}?supportsAllDrives=true&fields=id`,
        token,
        'POST',
        {
          name: input.title,
          mimeType: 'application/vnd.google-apps.spreadsheet',
          parents: [input.folderId],
        },
      );
      if (!file.id) throw new Error('Google không trả về id của file mới');
      spreadsheetId = file.id;
    } else {
      const created = await this.sendJson<{ spreadsheetId?: string }>(
        SHEETS_API,
        token,
        'POST',
        { properties: { title: input.title, locale: 'vi_VN' } },
      );
      if (!created.spreadsheetId)
        throw new Error('Google không trả về spreadsheetId');
      spreadsheetId = created.spreadsheetId;
    }
    const base = `${SHEETS_API}/${encodeURIComponent(spreadsheetId)}`;

    // Tab mặc định ("Sheet1"/"Trang tính1") → đổi tên thành tab đầu tiên, thêm các tab còn lại
    const meta = await this.sendJson<{
      sheets?: Array<{ properties?: { sheetId?: number } }>;
    }>(`${base}?fields=sheets.properties.sheetId`, token, 'GET');
    const firstSheetId = meta.sheets?.[0]?.properties?.sheetId ?? 0;
    const structure = await this.sendJson<{
      replies?: Array<{ addSheet?: { properties?: { sheetId?: number } } }>;
    }>(`${base}:batchUpdate`, token, 'POST', {
      requests: [
        {
          updateSheetProperties: {
            properties: {
              sheetId: firstSheetId,
              title: input.tabs[0].title,
              gridProperties: { frozenRowCount: 1 },
            },
            fields: 'title,gridProperties.frozenRowCount',
          },
        },
        ...input.tabs.slice(1).map((tab) => ({
          addSheet: {
            properties: {
              title: tab.title,
              gridProperties: { frozenRowCount: 1 },
            },
          },
        })),
      ],
    });
    const sheetIds = [
      firstSheetId,
      ...(structure.replies ?? [])
        .slice(1)
        .map((r) => r.addSheet?.properties?.sheetId ?? 0),
    ];

    await this.sendJson(`${base}/values:batchUpdate`, token, 'POST', {
      valueInputOption: 'RAW',
      data: input.tabs.map((tab) => ({
        range: `'${tab.title.replace(/'/g, "''")}'!A1`,
        values: tab.values,
      })),
    });

    // Định dạng chỉ để dễ nhìn – lỗi ở đây không ảnh hưởng dữ liệu
    await this.sendJson(`${base}:batchUpdate`, token, 'POST', {
      requests: sheetIds.map((sheetId) => ({
        repeatCell: {
          range: { sheetId, startRowIndex: 0, endRowIndex: 1 },
          cell: {
            userEnteredFormat: {
              textFormat: { bold: true },
              backgroundColor: { red: 0.92, green: 0.95, blue: 1 },
            },
          },
          fields: 'userEnteredFormat(textFormat,backgroundColor)',
        },
      })),
    }).catch((err: unknown) =>
      this.logger.warn(`Không định dạng được tiêu đề: ${String(err)}`),
    );

    if (input.shareWith) {
      await this.sendJson(
        `${DRIVE_API}/${encodeURIComponent(spreadsheetId)}/permissions?supportsAllDrives=true&sendNotificationEmail=false`,
        token,
        'POST',
        { role: 'writer', type: 'user', emailAddress: input.shareWith },
      ).catch((err: unknown) =>
        this.logger.warn(
          `Không chia sẻ được Sheet ${spreadsheetId} cho ${input.shareWith}: ${String(err)}`,
        ),
      );
    }

    return {
      spreadsheetId,
      url: `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
    };
  }

  /** Gọi API ghi (Sheets/Drive). Lỗi → Error kèm thông điệp của Google để hiện cho Admin */
  private async sendJson<T = unknown>(
    url: string,
    token: string,
    method: 'GET' | 'POST',
    body?: unknown,
  ): Promise<T> {
    const res = await this.request(url, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (res.ok) return (await res.json().catch(() => ({}))) as T;
    const detail = (await res.json().catch(() => null)) as {
      error?: { message?: string };
    } | null;
    const message = detail?.error?.message ?? `HTTP ${res.status}`;
    this.logger.warn(`Google API ${method} ${res.status}: ${message}`);
    throw new GoogleWriteError(res.status, message);
  }

  /** Access token sống 1 giờ, dùng lại tới khi còn 60 giây */
  private async getAccessToken(scope: string = SCOPE): Promise<string> {
    const now = Math.floor(Date.now() / 1000);
    const cached = this.cachedTokens.get(scope);
    if (cached && cached.expiresAt - 60 > now) {
      return cached.value;
    }

    const email = this.serviceAccountEmail;
    const privateKey = this.configService.get<string>('google.privateKey', '');
    if (!email || !privateKey) {
      throw new SheetReadException(
        'SHEET_NOT_CONFIGURED',
        'Chưa cấu hình GOOGLE_SA_EMAIL / GOOGLE_SA_PRIVATE_KEY trong .env',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }

    let assertion: string;
    try {
      assertion = signServiceAccountJwt(email, privateKey, now, scope);
    } catch (err) {
      throw new SheetReadException(
        'SHEET_AUTH_FAILED',
        `GOOGLE_SA_PRIVATE_KEY không hợp lệ: ${(err as Error).message}`,
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }

    const res = await this.request(TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion,
      }).toString(),
    });
    const body = (await res.json().catch(() => ({}))) as {
      access_token?: string;
      expires_in?: number;
      error?: string;
      error_description?: string;
    };
    if (!res.ok || !body.access_token) {
      this.logger.error(
        `Google từ chối service account: ${body.error} ${body.error_description ?? ''}`,
      );
      throw new SheetReadException(
        'SHEET_AUTH_FAILED',
        `Google từ chối service account (${body.error ?? res.status}). Kiểm tra GOOGLE_SA_EMAIL, GOOGLE_SA_PRIVATE_KEY và đã bật Google Sheets API.`,
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }

    this.cachedTokens.set(scope, {
      value: body.access_token,
      expiresAt: now + (body.expires_in ?? 3600),
    });
    return body.access_token;
  }

  private async getJson<T>(url: string, token: string): Promise<T> {
    const res = await this.request(url, {
      headers: { authorization: `Bearer ${token}` },
    });
    if (res.ok) return (await res.json()) as T;

    const detail = (await res.json().catch(() => null)) as {
      error?: { message?: string; status?: string };
    } | null;
    const googleMessage = detail?.error?.message ?? '';
    this.logger.warn(`Google Sheets API ${res.status}: ${googleMessage}`);
    throw this.mapHttpError(res.status, googleMessage);
  }

  private mapHttpError(
    status: number,
    googleMessage: string,
  ): SheetReadException {
    const table: Record<number, [SheetReadErrorCode, string]> = {
      403: [
        'SHEET_NOT_SHARED',
        `Hệ thống chưa có quyền đọc Sheet. Hãy chia sẻ quyền Người xem cho ${this.serviceAccountEmail}`,
      ],
      404: ['SHEET_NOT_FOUND', 'Không tìm thấy Sheet, kiểm tra lại link'],
      429: [
        'SHEET_RATE_LIMITED',
        'Google đang giới hạn số lần đọc, thử lại sau ít phút',
      ],
    };
    // 403 do chưa bật Sheets API cũng trả 403 – phân biệt bằng nội dung lỗi
    if (
      status === 403 &&
      /has not been used|is disabled|SERVICE_DISABLED/i.test(googleMessage)
    ) {
      return new SheetReadException(
        'SHEET_AUTH_FAILED',
        'Google Sheets API chưa được bật cho project của service account',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    // 400 với spreadsheetId sai định dạng
    if (status === 400) {
      return new SheetReadException(
        'SHEET_NOT_FOUND',
        'Link Sheet không hợp lệ',
      );
    }
    const [code, message] = table[status] ?? [
      'SHEET_READ_FAILED',
      `Không đọc được Sheet (Google trả lỗi ${status})`,
    ];
    return new SheetReadException(code, message);
  }

  private async request(url: string, init: RequestInit): Promise<Response> {
    const timeoutMs = this.configService.get<number>(
      'google.sheetsReadTimeoutMs',
      10000,
    );
    try {
      return await this.fetchImpl(url, {
        ...init,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      const name = (err as Error).name;
      if (name === 'TimeoutError' || name === 'AbortError') {
        throw new SheetReadException(
          'SHEET_TIMEOUT',
          'Google phản hồi chậm, thử lại',
          HttpStatus.SERVICE_UNAVAILABLE,
        );
      }
      throw new SheetReadException(
        'SHEET_READ_FAILED',
        `Không kết nối được Google: ${(err as Error).message}`,
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
  }
}

/** JWT RS256 theo luồng OAuth2 "service account" của Google */
export function signServiceAccountJwt(
  email: string,
  privateKey: string,
  nowSec: number,
  scope: string = SCOPE,
): string {
  const encode = (obj: object) =>
    Buffer.from(JSON.stringify(obj)).toString('base64url');
  const unsigned = `${encode({ alg: 'RS256', typ: 'JWT' })}.${encode({
    iss: email,
    scope,
    aud: TOKEN_URL,
    iat: nowSec,
    exp: nowSec + 3600,
  })}`;
  const signature = createSign('RSA-SHA256')
    .update(unsigned)
    .sign(privateKey, 'base64url');
  return `${unsigned}.${signature}`;
}
