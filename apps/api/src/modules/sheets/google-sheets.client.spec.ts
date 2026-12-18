import { ConfigService } from '@nestjs/config';
import { createVerify, generateKeyPairSync } from 'node:crypto';
import { cloneTabs, SAMPLE_TITLE } from './__fixtures__/sample-sheet.js';
import { GoogleSheetsClient } from './google-sheets.client.js';
import { SheetReadException } from './sheet-read.exception.js';

/**
 * Unit test với Google giả lập (không gọi mạng):
 * kiểm tra ký JWT, URL gọi Sheets API, ánh xạ lỗi, cache token, timeout.
 */
const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
});
const PRIVATE_PEM = privateKey
  .export({ type: 'pkcs8', format: 'pem' })
  .toString();
const SA_EMAIL = 'tour-sheet-reader@test.iam.gserviceaccount.com';
const SHEET_ID = '1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789';

type Handler = (url: URL, init: RequestInit) => Response | Promise<Response>;

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

/** Google giả: token → metadata → batchGet theo dữ liệu mẫu */
function fakeGoogle(
  overrides: Partial<Record<'token' | 'meta' | 'batch', Handler>> = {},
) {
  const calls: Array<{ url: URL; init: RequestInit }> = [];
  const tabs = cloneTabs();
  const handler = async (
    input: string | URL | Request,
    init: RequestInit = {},
  ) => {
    const url = new URL(String(input));
    calls.push({ url, init });
    if (url.hostname === 'oauth2.googleapis.com') {
      return (
        overrides.token?.(url, init) ??
        json(200, { access_token: 'tok-1', expires_in: 3600 })
      );
    }
    if (url.pathname.endsWith(':batchGet')) {
      if (overrides.batch) return overrides.batch(url, init);
      const ranges = url.searchParams
        .getAll('ranges')
        .map((r) => r.replace(/^'|'$/g, ''));
      return json(200, {
        valueRanges: ranges.map((r) => ({ range: r, values: tabs[r] })),
      });
    }
    return (
      overrides.meta?.(url, init) ??
      json(200, {
        properties: { title: SAMPLE_TITLE },
        sheets: [...Object.keys(tabs), 'Ghi chú riêng'].map((title) => ({
          properties: { title },
        })),
      })
    );
  };
  return { calls, handler };
}

function makeClient(
  google = fakeGoogle(),
  config: Record<string, unknown> = {},
) {
  const client = new GoogleSheetsClient(
    new ConfigService({
      google: {
        serviceAccountEmail: SA_EMAIL,
        privateKey: PRIVATE_PEM,
        sheetsReadTimeoutMs: 2000,
        ...config,
      },
    }),
  );
  client.fetchImpl = google.handler as typeof fetch;
  return { client, calls: google.calls };
}

const WANTED = ['Hành khách', 'Xe', 'Round', 'Guide', 'Phân công'];

describe('GoogleSheetsClient', () => {
  it('đọc metadata + 5 tab trong một request batchGet', async () => {
    const { client, calls } = makeClient();
    const result = await client.readSpreadsheet(SHEET_ID, WANTED);

    expect(result.title).toBe(SAMPLE_TITLE);
    expect(result.tabTitles).toContain('Ghi chú riêng');
    expect(Object.keys(result.values)).toEqual(WANTED);
    expect(result.values['Xe'][1]).toEqual([
      'BUS01',
      '29B-123.45',
      '45',
      '',
      'Phạm Văn Tài',
      '0912 345 678',
    ]);
    expect(calls.map((c) => c.url.hostname)).toEqual([
      'oauth2.googleapis.com',
      'sheets.googleapis.com',
      'sheets.googleapis.com',
    ]);

    const batch = calls[2].url;
    expect(batch.searchParams.get('valueRenderOption')).toBe('FORMATTED_VALUE');
    expect(batch.searchParams.getAll('ranges')).toEqual(
      WANTED.map((t) => `'${t}'`),
    );
    expect(calls[1].init.headers).toEqual({ authorization: 'Bearer tok-1' });
  });

  it('ký JWT RS256 đúng chuẩn service account của Google', async () => {
    const { client, calls } = makeClient();
    await client.readSpreadsheet(SHEET_ID, WANTED);

    const form = new URLSearchParams(String(calls[0].init.body));
    expect(form.get('grant_type')).toBe(
      'urn:ietf:params:oauth:grant-type:jwt-bearer',
    );
    const [header, payload, signature] = form.get('assertion')!.split('.');
    expect(JSON.parse(Buffer.from(header, 'base64url').toString())).toEqual({
      alg: 'RS256',
      typ: 'JWT',
    });
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString());
    expect(claims).toMatchObject({
      iss: SA_EMAIL,
      scope: 'https://www.googleapis.com/auth/spreadsheets.readonly',
      aud: 'https://oauth2.googleapis.com/token',
    });
    expect(claims.exp - claims.iat).toBe(3600);
    const ok = createVerify('RSA-SHA256')
      .update(`${header}.${payload}`)
      .verify(publicKey, signature, 'base64url');
    expect(ok).toBe(true);
  });

  it('dùng lại access token cho lần đọc sau', async () => {
    const { client, calls } = makeClient();
    await client.readSpreadsheet(SHEET_ID, WANTED);
    await client.readSpreadsheet(SHEET_ID, WANTED);
    expect(
      calls.filter((c) => c.url.hostname === 'oauth2.googleapis.com'),
    ).toHaveLength(1);
  });

  it('khớp tên tab không phân biệt hoa thường / dấu, tab thiếu thì bỏ qua', async () => {
    const google = fakeGoogle({
      meta: () =>
        json(200, {
          properties: { title: 'x' },
          sheets: [{ properties: { title: 'HANH KHACH' } }],
        }),
      batch: (url) => {
        expect(url.searchParams.getAll('ranges')).toEqual(["'HANH KHACH'"]);
        return json(200, { valueRanges: [{ values: [['Mã'], ['P001']] }] });
      },
    });
    const { client } = makeClient(google);
    const result = await client.readSpreadsheet(SHEET_ID, WANTED);
    expect(result.values).toEqual({ 'HANH KHACH': [['Mã'], ['P001']] });
  });

  it('tên tab có dấu nháy đơn được escape theo cú pháp A1', async () => {
    const google = fakeGoogle({
      meta: () =>
        json(200, {
          properties: { title: 'x' },
          sheets: [{ properties: { title: 'Xe' } }],
        }),
      batch: (url) => {
        expect(url.searchParams.getAll('ranges')).toEqual(["'Xe'"]);
        return json(200, { valueRanges: [{}] });
      },
    });
    const { client } = makeClient(google);
    expect((await client.readSpreadsheet(SHEET_ID, ['Xe'])).values).toEqual({
      Xe: [],
    });
  });

  it.each([
    [403, 'The caller does not have permission', 'SHEET_NOT_SHARED', SA_EMAIL],
    [
      403,
      'Google Sheets API has not been used in project 123 before or it is disabled',
      'SHEET_AUTH_FAILED',
      'chưa được bật',
    ],
    [
      404,
      'Requested entity was not found.',
      'SHEET_NOT_FOUND',
      'Không tìm thấy',
    ],
    [429, 'Quota exceeded', 'SHEET_RATE_LIMITED', 'giới hạn'],
    [500, 'Internal error', 'SHEET_READ_FAILED', '500'],
  ])('Google trả %i → %s', async (status, googleMessage, code, text) => {
    const { client } = makeClient(
      fakeGoogle({
        meta: () => json(status, { error: { message: googleMessage } }),
      }),
    );
    const err = await client
      .readSpreadsheet(SHEET_ID, WANTED)
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(SheetReadException);
    expect((err as SheetReadException).code).toBe(code);
    expect((err as SheetReadException).message).toContain(text);
  });

  it('Google từ chối service account → SHEET_AUTH_FAILED (503)', async () => {
    const { client } = makeClient(
      fakeGoogle({
        token: () =>
          json(400, {
            error: 'invalid_grant',
            error_description: 'Invalid JWT Signature.',
          }),
      }),
    );
    const err = (await client
      .readSpreadsheet(SHEET_ID, WANTED)
      .catch((e: unknown) => e)) as SheetReadException;
    expect(err.code).toBe('SHEET_AUTH_FAILED');
    expect(err.getStatus()).toBe(503);
  });

  it('chưa cấu hình .env → SHEET_NOT_CONFIGURED, không gọi mạng', async () => {
    const { client, calls } = makeClient(fakeGoogle(), { privateKey: '' });
    const err = (await client
      .readSpreadsheet(SHEET_ID, WANTED)
      .catch((e: unknown) => e)) as SheetReadException;
    expect(err.code).toBe('SHEET_NOT_CONFIGURED');
    expect(calls).toHaveLength(0);
  });

  it('private key sai định dạng → SHEET_AUTH_FAILED', async () => {
    const { client } = makeClient(fakeGoogle(), {
      privateKey: '-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----',
    });
    const err = (await client
      .readSpreadsheet(SHEET_ID, WANTED)
      .catch((e: unknown) => e)) as SheetReadException;
    expect(err.code).toBe('SHEET_AUTH_FAILED');
  });

  it('Google phản hồi quá thời gian → SHEET_TIMEOUT', async () => {
    const google = fakeGoogle({
      meta: (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener('abort', () =>
            reject(init.signal?.reason),
          );
        }),
    });
    const { client } = makeClient(google, { sheetsReadTimeoutMs: 50 });
    const err = (await client
      .readSpreadsheet(SHEET_ID, WANTED)
      .catch((e: unknown) => e)) as SheetReadException;
    expect(err.code).toBe('SHEET_TIMEOUT');
  });

  it('mất mạng → SHEET_READ_FAILED', async () => {
    const { client } = makeClient(
      fakeGoogle({
        token: () => Promise.reject(new TypeError('fetch failed')),
      }),
    );
    const err = (await client
      .readSpreadsheet(SHEET_ID, WANTED)
      .catch((e: unknown) => e)) as SheetReadException;
    expect(err.code).toBe('SHEET_READ_FAILED');
  });
});
