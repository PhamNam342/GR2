import { parseDurationToSeconds, parsePositiveInt } from './duration.util.js';

describe('parseDurationToSeconds', () => {
  it.each([
    ['30s', 30],
    ['15m', 900],
    ['12h', 43200],
    ['7d', 604800],
    ['900', 900],
    [' 2H ', 7200],
    [120, 120],
  ])('%s → %i giây', (input, expected) => {
    expect(parseDurationToSeconds(input, 1)).toBe(expected);
  });

  it.each([undefined, null, '', 'abc', '15x', '-5m', 0, -1, Number.NaN])(
    'giá trị không hợp lệ (%s) → dùng mặc định',
    (input) => {
      expect(parseDurationToSeconds(input as string, 42)).toBe(42);
    },
  );
});

describe('parsePositiveInt', () => {
  it('đọc số dương, sai thì dùng mặc định', () => {
    expect(parsePositiveInt('30', 1)).toBe(30);
    expect(parsePositiveInt(undefined, 5)).toBe(5);
    expect(parsePositiveInt('0', 5)).toBe(5);
    expect(parsePositiveInt('abc', 5)).toBe(5);
  });
});
