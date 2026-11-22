import {
  normalizeName,
  normalizePhone,
  normalizePlate,
  parseJoining,
  parseRoundList,
  parseSpreadsheetId,
  parseVnDateRange,
  parseVnDateTime,
} from './sheet-text.util.js';

describe('normalizeName', () => {
  it('bỏ dấu, viết thường, gộp khoảng trắng', () => {
    expect(normalizeName('  Hành   KHÁCH ')).toBe('hanh khach');
    expect(normalizeName('Phân công')).toBe('phan cong');
    expect(normalizeName('Đón khách')).toBe('don khach');
  });
});

describe('normalizePhone', () => {
  it.each([
    ['0901 234 567', '0901234567'],
    ['0901.234.567', '0901234567'],
    ['+84 901 234 567', '0901234567'],
    ['84901234567', '0901234567'],
    ['901234567', '0901234567'], // Sheet làm mất số 0 đầu
  ])('%s → %s', (input, expected) => {
    expect(normalizePhone(input)).toEqual({
      phone: expected,
      raw: input,
      valid: true,
    });
  });

  it('trống → hợp lệ nhưng null', () => {
    expect(normalizePhone('  ')).toEqual({
      phone: null,
      raw: null,
      valid: true,
    });
  });

  it.each(['090 123', 'abc', '09012345678'])(
    '%s → không hợp lệ, giữ giá trị gốc',
    (input) => {
      expect(normalizePhone(input)).toEqual({
        phone: null,
        raw: input,
        valid: false,
      });
    },
  );
});

describe('parseJoining', () => {
  it.each(['TRUE', 'true', 'x', 'Có', '1', ''])('%s → true', (v) => {
    expect(parseJoining(v)).toBe(true);
  });
  it.each(['FALSE', 'không', 'No', '0'])('%s → false', (v) => {
    expect(parseJoining(v)).toBe(false);
  });
  it('giá trị lạ → null', () => {
    expect(parseJoining('chắc vậy')).toBeNull();
  });
});

describe('parseVnDateTime', () => {
  it('giờ Việt Nam → UTC', () => {
    expect(parseVnDateTime('20/10/2026 06:30')).toBe(
      '2026-10-19T23:30:00.000Z',
    );
    expect(parseVnDateTime('2026-10-20 06:30')).toBe(
      '2026-10-19T23:30:00.000Z',
    );
    expect(parseVnDateTime('5/1/2026 7:05')).toBe('2026-01-05T00:05:00.000Z');
    expect(parseVnDateTime('20-10-2026 06:30:00')).toBe(
      '2026-10-19T23:30:00.000Z',
    );
  });

  it.each([
    '32/10/2026 06:30',
    '31/02/2026 06:30',
    '20/10/2026',
    '20/10/2026 25:00',
    'abc',
    '',
  ])('%s → null', (v) => {
    expect(parseVnDateTime(v)).toBeNull();
  });
});

describe('parseVnDateRange', () => {
  it('đầu ngày và cuối ngày theo giờ Việt Nam', () => {
    expect(
      new Date(parseVnDateRange('20/10/2026', 'start')!).toISOString(),
    ).toBe('2026-10-19T17:00:00.000Z');
    expect(new Date(parseVnDateRange('2026-10-22', 'end')!).toISOString()).toBe(
      '2026-10-22T16:59:59.999Z',
    );
    expect(parseVnDateRange(undefined, 'start')).toBeNull();
  });
});

describe('parseSpreadsheetId', () => {
  const id = '1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789';

  it('lấy ID từ link Google Sheet', () => {
    expect(
      parseSpreadsheetId(
        `https://docs.google.com/spreadsheets/d/${id}/edit#gid=0`,
      ),
    ).toBe(id);
    expect(
      parseSpreadsheetId(`https://docs.google.com/spreadsheets/d/${id}`),
    ).toBe(id);
  });

  it('nhận ID trần', () => {
    expect(parseSpreadsheetId(id)).toBe(id);
  });

  it.each([
    `http://docs.google.com/spreadsheets/d/${id}/edit`,
    `https://evil.com/spreadsheets/d/${id}/edit`,
    `https://docs.google.com.evil.com/spreadsheets/d/${id}`,
    'https://docs.google.com/document/d/abc/edit',
    'không phải link',
    '',
    undefined,
  ])('từ chối %s', (input) => {
    expect(parseSpreadsheetId(input)).toBeNull();
  });
});

describe('normalizePlate', () => {
  it.each([
    ['29B-123.45', '29B12345'],
    ['29b 123 45', '29B12345'],
    ['  ', null],
  ])('%s → %s', (input, expected) => {
    expect(normalizePlate(input)).toBe(expected);
  });
});

describe('parseRoundList', () => {
  it.each([
    ['2, 3', [2, 3]],
    ['Round 3; round 2', [2, 3]],
    ['R1 và R2', [1, 2]],
    ['2 2', [2]],
    ['', []],
  ])('%s → %j', (input, orders) => {
    expect(parseRoundList(input)).toEqual({ orders, invalid: [] });
  });

  it('phần không hiểu được trả về invalid', () => {
    expect(parseRoundList('2, sáng mai')).toEqual({
      orders: [2],
      invalid: ['sang', 'mai'],
    });
  });
});
