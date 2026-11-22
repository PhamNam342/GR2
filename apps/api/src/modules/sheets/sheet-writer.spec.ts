import { SHEET_TABS } from '@tour/shared';
import { cloneTabs } from './__fixtures__/sample-sheet.js';
import { parseSheet, type RawTabs } from './sheet-parser.js';
import { buildTripSheetTabs, formatVnDateTime } from './sheet-writer.js';

function toRaw(tabs: Record<string, string[][]>): RawTabs {
  return {
    passengers: tabs[SHEET_TABS.passengers],
    buses: tabs[SHEET_TABS.buses],
    rounds: tabs[SHEET_TABS.rounds],
    guides: tabs[SHEET_TABS.guides],
    assignments: tabs[SHEET_TABS.assignments],
  };
}

/** Bỏ số dòng – Sheet tạo mới có thể xếp dòng khác Sheet gốc */
function withoutRows<T extends { row: number }>(items: T[]) {
  return items.map(({ row: _row, ...rest }) => rest);
}

describe('buildTripSheetTabs', () => {
  it('Sheet tạo ra đọc lại được bằng parseSheet và giữ nguyên dữ liệu (round-trip)', () => {
    const original = parseSheet(toRaw(cloneTabs()));
    expect(original.issues).toEqual([]);

    const tabs = buildTripSheetTabs(original.data);
    expect(tabs.map((t) => t.title)).toEqual([
      SHEET_TABS.passengers,
      SHEET_TABS.buses,
      SHEET_TABS.rounds,
      SHEET_TABS.guides,
      SHEET_TABS.assignments,
    ]);

    const reread = parseSheet(
      toRaw(Object.fromEntries(tabs.map((t) => [t.title, t.values]))),
    );
    expect(reread.issues).toEqual([]);
    expect(withoutRows(reread.data.passengers)).toEqual(
      withoutRows(original.data.passengers),
    );
    expect(withoutRows(reread.data.buses)).toEqual(
      withoutRows(original.data.buses),
    );
    expect(withoutRows(reread.data.guides)).toEqual(
      withoutRows(original.data.guides),
    );
    expect(reread.data.rounds.map((r) => [r.order, r.name, r.startAt])).toEqual(
      original.data.rounds.map((r) => [r.order, r.name, r.startAt]),
    );
    const key = (a: {
      busCode: string;
      roundOrder: number;
      guideEmail: string;
    }) => `${a.busCode}|${a.roundOrder}|${a.guideEmail}`;
    expect(reread.data.assignments.map(key).sort()).toEqual(
      original.data.assignments.map(key).sort(),
    );
  });

  it('giữ số 0 đầu SĐT và ghi TRUE/FALSE cho cột Tham gia', () => {
    const tabs = buildTripSheetTabs({
      passengers: [
        {
          row: 0,
          code: 'P1',
          fullName: 'A',
          phone: '0901234567',
          phoneRaw: null,
          busCode: 'BUS01',
          note: null,
          joining: false,
          excusedRounds: [],
        },
      ],
      buses: [],
      rounds: [],
      guides: [],
      assignments: [],
    });
    expect(tabs[0].values[1]).toEqual([
      'P1',
      'A',
      '0901234567',
      'BUS01',
      '',
      'FALSE',
      '',
    ]);
  });

  it('formatVnDateTime đổi UTC sang giờ Việt Nam', () => {
    expect(formatVnDateTime('2026-10-19T23:30:00.000Z')).toBe(
      '20/10/2026 06:30',
    );
    expect(formatVnDateTime(null)).toBe('');
  });
});
