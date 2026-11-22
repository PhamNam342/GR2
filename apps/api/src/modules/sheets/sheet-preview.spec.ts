import { cloneTabs, SAMPLE_TITLE } from './__fixtures__/sample-sheet.js';
import type { RawSpreadsheet } from './google-sheets.client.js';
import { buildSheetPreview } from './sheet-preview.js';

function raw(tabs = cloneTabs()): RawSpreadsheet {
  return {
    spreadsheetId: 'abc',
    title: SAMPLE_TITLE,
    tabTitles: Object.keys(tabs),
    values: tabs,
  };
}

describe('buildSheetPreview', () => {
  it('ghép đủ: sheet, summary, data, issues', async () => {
    const readAt = new Date('2026-10-15T01:30:00Z');
    const result = await buildSheetPreview(
      raw(),
      { tripStartDate: '20/10/2026', tripEndDate: '22/10/2026' },
      undefined,
      readAt,
    );

    expect(result.sheet).toEqual({
      spreadsheetId: 'abc',
      title: SAMPLE_TITLE,
      readAt: '2026-10-15T01:30:00.000Z',
    });
    expect(result.summary).toEqual({
      passengers: 10,
      joining: 9,
      buses: 3,
      rounds: 3,
      guides: 7,
      assignments: 9,
      errors: 0,
      warnings: 1,
    });
    expect(result.data.guides.every((g) => g.account === 'UNKNOWN')).toBe(true);
  });

  it('thiếu tab → SHEET_TAB_MISSING liệt kê các tab hiện có', async () => {
    const tabs = cloneTabs();
    delete tabs['Phân công'];
    const result = await buildSheetPreview(raw(tabs), {});

    expect(result.issues[0]).toMatchObject({
      severity: 'ERROR',
      code: 'SHEET_TAB_MISSING',
      tab: 'Phân công',
    });
    expect(result.issues[0].message).toContain('Hành khách, Xe, Round, Guide');
    expect(result.data.assignments).toEqual([]);
  });

  it('có hàm tra tài khoản → gắn trạng thái Guide và đếm cảnh báo', async () => {
    const result = await buildSheetPreview(raw(), {}, async (email) =>
      email === 'tran.minh@tour.vn' ? { role: 'GUIDE', isActive: true } : null,
    );
    expect(result.data.guides[0].account).toBe('EXISTING');
    expect(result.data.guides[1].account).toBe('WILL_CREATE');
    expect(result.summary.warnings).toBe(1 + 6); // P010 + 6 Guide sẽ được tạo
  });
});
