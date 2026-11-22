import { sampleCreateTripRequest } from './__fixtures__/create-trip-request.js';
import { parseCreateTripBody } from './create-trip.schema.js';
import {
  hasErrors,
  toIsoDate,
  toTripColumns,
  validateForCreate,
  validateTripInfo,
} from './trip-validation.js';
import { generateTemporaryPassword } from './temp-password.util.js';

const parse = (body: unknown) => {
  const r = parseCreateTripBody(body);
  if (!r.ok) throw new Error(JSON.stringify(r.details));
  return r.value;
};
const errorCodes = (issues: { severity: string; code: string }[]) =>
  issues.filter((i) => i.severity === 'ERROR').map((i) => i.code);

describe('toIsoDate', () => {
  it.each([
    ['20/10/2026', '2026-10-20'],
    ['1/2/2026', '2026-02-01'],
    ['2026-10-20', '2026-10-20'],
    ['31/02/2026', null],
    ['', null],
    ['20.10.2026', null],
  ])('%s → %s', (input, expected) => {
    expect(toIsoDate(input)).toBe(expected);
  });
});

describe('parseCreateTripBody', () => {
  it('chuẩn hóa chuỗi giống parser và bỏ trạng thái tài khoản client gửi', () => {
    const body = sampleCreateTripRequest();
    body.trip.code = ' hl-t10 ';
    body.passengers[0].busCode = ' bus01 ';
    body.guides[0].email = ' Tran.Minh@Tour.VN ';
    body.guides[0].account = 'EXISTING';
    const v = parse(body);
    expect(v.trip.code).toBe('HL-T10');
    expect(v.passengers[0].busCode).toBe('BUS01');
    expect(v.guides[0]).toMatchObject({
      email: 'tran.minh@tour.vn',
      account: 'UNKNOWN',
    });
  });

  it('nháp cũ chưa có excusedRounds → []', () => {
    const body = sampleCreateTripRequest() as unknown as {
      passengers: Record<string, unknown>[];
    };
    delete body.passengers[0].excusedRounds;
    expect(parse(body).passengers[0].excusedRounds).toEqual([]);
  });

  it('sai kiểu / thiếu trường → danh sách lỗi có đường dẫn', () => {
    const r = parseCreateTripBody({
      status: 'READY',
      trip: { name: 1 },
      passengers: 'x',
    });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.details.map((d) => d.path)).toEqual(
        expect.arrayContaining(['trip.name', 'passengers', 'buses']),
      );
    }
  });
});

describe('validateTripInfo', () => {
  it('nháp chỉ cần tên', () => {
    const trip = {
      name: 'A',
      code: '',
      startDate: '',
      endDate: '',
      sheetUrl: null,
    };
    expect(validateTripInfo(trip, 'DRAFT')).toEqual([]);
    expect(
      errorCodes(validateTripInfo({ ...trip, name: '' }, 'DRAFT')),
    ).toEqual(['TRIP_NAME_EMPTY']);
  });

  it('tạo Trip cần mã, ngày đúng thứ tự, link Sheet hợp lệ', () => {
    const codes = errorCodes(
      validateTripInfo(
        {
          name: 'A',
          code: '',
          startDate: '22/10/2026',
          endDate: '20/10/2026',
          sheetUrl: 'https://example.com/x',
        },
        'READY',
      ),
    );
    expect(codes).toEqual([
      'TRIP_CODE_EMPTY',
      'TRIP_DATE_INVALID',
      'TRIP_SHEET_URL_INVALID',
    ]);
  });
});

describe('toTripColumns', () => {
  it('ngày sai / ngược thứ tự thì chưa lưu vào cột (nháp)', () => {
    const cols = toTripColumns({
      name: 'A',
      code: '',
      startDate: '22/10/2026',
      endDate: '20/10/2026',
      sheetUrl: null,
    });
    expect(cols).toMatchObject({ code: null, startDate: null, endDate: null });
  });

  it('tách spreadsheetId từ link', () => {
    const cols = toTripColumns(parse(sampleCreateTripRequest()).trip);
    expect(cols).toMatchObject({
      code: 'HL-T10',
      startDate: '2026-10-20',
      endDate: '2026-10-22',
      sheetSpreadsheetId: '1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789',
    });
  });
});

describe('validateForCreate', () => {
  it('dữ liệu mẫu tạo được (chỉ có cảnh báo)', () => {
    const issues = validateForCreate(parse(sampleCreateTripRequest()));
    expect(hasErrors(issues)).toBe(false);
  });

  it('khách tham gia chưa có xe: đọc Sheet là cảnh báo, tạo Trip là LỖI', () => {
    const req = parse(
      sampleCreateTripRequest('READY', (t) => (t['Hành khách'][1][3] = '')),
    );
    expect(validateForCreate(req)).toContainEqual(
      expect.objectContaining({
        severity: 'ERROR',
        code: 'PASSENGER_BUS_EMPTY',
        row: 2,
      }),
    );
  });

  it('dữ liệu do client sửa vẫn bị kiểm tra lại: Round thiếu giờ, không ai tham gia, danh sách trống', () => {
    const req = parse(sampleCreateTripRequest());
    req.rounds[0].startAt = null;
    req.passengers.forEach((p) => (p.joining = false));
    req.buses = [];
    req.assignments = [];
    const codes = errorCodes(validateForCreate(req));
    expect(codes).toEqual(
      expect.arrayContaining([
        'SHEET_TAB_EMPTY',
        'TRIP_NO_JOINING_PASSENGER',
        'ROUND_TIME_INVALID',
      ]),
    );
  });
});

describe('generateTemporaryPassword', () => {
  it('12 ký tự, có hoa / thường / số, không có ký tự dễ nhầm', () => {
    for (let i = 0; i < 50; i++) {
      const p = generateTemporaryPassword();
      expect(p).toHaveLength(12);
      expect(p).toMatch(/[A-Z]/);
      expect(p).toMatch(/[a-z]/);
      expect(p).toMatch(/\d/);
      expect(p).not.toMatch(/[0O1lI]/);
    }
  });
});
