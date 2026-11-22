import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { ConfigService } from '@nestjs/config';
import { AppsScriptClient, AppsScriptError } from './apps-script.client.js';

const SECRET = 'x'.repeat(40);
const URL_OK =
  'https://script.google.com/macros/s/AKfycbx1234567890abcdefghij/exec';
const CODE_GS = readFileSync(
  fileURLToPath(
    new URL(
      '../../../../../apps-script/create-trip-sheet/Code.gs',
      import.meta.url,
    ),
  ),
  'utf8',
);

function makeClient(url = URL_OK, secret = SECRET) {
  return new AppsScriptClient(
    new ConfigService({ sheets: { webappUrl: url, appsScriptSecret: secret } }),
  );
}

/**
 * Chạy Code.gs thật trong vm với các dịch vụ Apps Script giả,
 * để kiểm tra chữ ký Node ↔ Apps Script khớp nhau và dữ liệu được ghi đúng.
 */
function fakeAppsScript(secret = SECRET) {
  const props = new Map<string, string>([['SECRET', secret]]);
  const sheets: Array<{
    name: string;
    values?: string[][];
    format?: string;
    frozen?: number;
  }> = [];
  const editors: string[] = [];
  let created = 0;

  const makeSheet = (name: string) => {
    const sheet = {
      name,
      values: undefined as string[][] | undefined,
      format: undefined as string | undefined,
      frozen: 0,
    };
    sheets.push(sheet);
    const api = {
      setName(n: string) {
        sheet.name = n;
        return api;
      },
      getRange(_r: number, _c: number, rows: number) {
        const range = {
          setNumberFormat(f: string) {
            if (rows > 1 || !sheet.format) sheet.format = f;
            return range;
          },
          setValues(v: string[][]) {
            sheet.values = v;
            return range;
          },
          setFontWeight: () => range,
          setBackground: () => range,
        };
        return range;
      },
      setFrozenRows(n: number) {
        sheet.frozen = n;
      },
      autoResizeColumns() {},
    };
    return api;
  };

  const context = {
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k: string) => props.get(k) ?? null,
        setProperty: (k: string, v: string) => props.set(k, v),
      }),
    },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    Utilities: {
      Charset: { UTF_8: 'UTF_8' },
      // Apps Script trả mảng byte CÓ DẤU (-128..127)
      computeHmacSha256Signature: (value: string, key: string) =>
        Array.from(
          new Int8Array(
            createHmac('sha256', key).update(value, 'utf8').digest(),
          ),
        ),
    },
    SpreadsheetApp: {
      create: (title: string) => {
        created += 1;
        const id = `SHEET_${created}`;
        const first = makeSheet('Sheet1');
        return {
          title,
          getId: () => id,
          getUrl: () => `https://docs.google.com/spreadsheets/d/${id}/edit`,
          getSheets: () => [first],
          insertSheet: (name: string) => makeSheet(name),
        };
      },
    },
    DriveApp: {
      getFileById: () => ({
        isTrashed: () => false,
        moveTo() {},
        addEditor: (email: string) => editors.push(email),
      }),
      getFolderById: () => ({}),
    },
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: (text: string) => ({
        text,
        setMimeType: () => ({ text }),
      }),
    },
    Logger: { log() {} },
    JSON,
    Date,
    Math,
    Number,
    String,
    Array,
  };
  runInNewContext(CODE_GS, context);
  const doPost = (
    context as unknown as { doPost: (e: unknown) => { text: string } }
  ).doPost;

  const fetchImpl: typeof fetch = async (_input, init) =>
    new Response(
      doPost({ postData: { contents: init?.body as string } }).text,
      {
        status: 200,
      },
    );
  return { fetchImpl, sheets, editors, props, created: () => created };
}

const TABS = [
  {
    title: 'Hành khách',
    values: [
      ['Mã', 'Họ tên', 'Số điện thoại', 'Tham gia'],
      ['P001', 'Nguyễn Văn An', '0912345678', 'TRUE'],
    ],
  },
  { title: 'Xe', values: [['Mã xe', 'Biển số'], ['XE01']] },
];

describe('AppsScriptClient', () => {
  it('chỉ coi là đã cấu hình khi URL là Web app /exec và khóa đủ 32 ký tự', () => {
    expect(makeClient().configured).toBe(true);
    expect(makeClient('', SECRET).configProblem).toBeNull();
    expect(
      makeClient('https://script.google.com/macros/s/.../exec').configured,
    ).toBe(false);
    expect(
      makeClient('https://script.google.com/macros/s/.../exec').configProblem,
    ).toMatch(/APPS_SCRIPT_WEBAPP_URL/);
    expect(makeClient(URL_OK, 'short').configProblem).toMatch(
      /APPS_SCRIPT_SECRET/,
    );
  });

  it('Code.gs kiểm được chữ ký của API, tạo đủ tab dạng chữ thuần và chia sẻ', async () => {
    const gs = fakeAppsScript();
    const client = makeClient();
    client.fetchImpl = gs.fetchImpl;

    const result = await client.createSpreadsheet({
      tripId: 'trip-1',
      title: 'QN-01 · Quảng Ninh',
      tabs: TABS,
      editors: [
        'admin@tour.vn',
        'sa@x.iam.gserviceaccount.com',
        'admin@tour.vn',
        '',
      ],
    });

    expect(result).toEqual({
      spreadsheetId: 'SHEET_1',
      url: 'https://docs.google.com/spreadsheets/d/SHEET_1/edit',
    });
    expect(gs.sheets.map((s) => s.name)).toEqual(['Hành khách', 'Xe']);
    expect(gs.sheets[0].format).toBe('@');
    expect(gs.sheets[0].values?.[1][2]).toBe('0912345678');
    // Dòng ngắn được bù cho đủ cột
    expect(gs.sheets[1].values?.[1]).toEqual(['XE01', '']);
    expect(gs.sheets[0].frozen).toBe(1);
    expect(gs.editors).toEqual([
      'admin@tour.vn',
      'sa@x.iam.gserviceaccount.com',
    ]);
  });

  it('gọi lại cùng tripId thì dùng lại Sheet cũ, không tạo trùng', async () => {
    const gs = fakeAppsScript();
    const client = makeClient();
    client.fetchImpl = gs.fetchImpl;
    const input = { tripId: 'trip-2', title: 'T', tabs: TABS, editors: [] };

    const a = await client.createSpreadsheet(input);
    const b = await client.createSpreadsheet(input);
    expect(b).toEqual(a);
    expect(gs.created()).toBe(1);
  });

  it('khóa API khác Script property SECRET → báo sai chữ ký', async () => {
    const gs = fakeAppsScript('y'.repeat(40));
    const client = makeClient();
    client.fetchImpl = gs.fetchImpl;
    await expect(
      client.createSpreadsheet({
        tripId: 't',
        title: 'T',
        tabs: TABS,
        editors: [],
      }),
    ).rejects.toThrow(/Sai chữ ký/);
    expect(gs.created()).toBe(0);
  });

  it('request quá 5 phút bị từ chối (chống gửi lại)', async () => {
    const gs = fakeAppsScript();
    const payload = JSON.stringify({
      action: 'createTripSheet',
      ts: Date.now() - 10 * 60 * 1000,
      tripId: 't',
      title: 'T',
      tabs: TABS,
    });
    const signature = createHmac('sha256', SECRET)
      .update(payload)
      .digest('hex');
    const res = await gs.fetchImpl(URL_OK, {
      method: 'POST',
      body: JSON.stringify({ payload, signature }),
    });
    expect(await res.json()).toEqual({
      ok: false,
      error: 'Request đã hết hạn (lệch giờ quá 5 phút)',
    });
  });

  it('trang HTML (chưa Deploy / sai quyền) và lỗi mạng → AppsScriptError dễ hiểu', async () => {
    const client = makeClient();
    client.fetchImpl = async () =>
      new Response('<html>Sign in</html>', { status: 200 });
    const input = { tripId: 't', title: 'T', tabs: TABS, editors: [] };
    await expect(client.createSpreadsheet(input)).rejects.toThrow(
      /Who has access: Anyone/,
    );

    client.fetchImpl = async () => {
      throw new TypeError('fetch failed');
    };
    await expect(client.createSpreadsheet(input)).rejects.toBeInstanceOf(
      AppsScriptError,
    );
  });
});
