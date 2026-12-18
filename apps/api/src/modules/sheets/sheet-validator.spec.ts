import type { SheetIssueCode, SheetPreviewData } from '@tour/shared';
import { cloneTabs } from './__fixtures__/sample-sheet.js';
import { parseSheet } from './sheet-parser.js';
import {
  applyGuideAccounts,
  sortIssues,
  validateSheet,
} from './sheet-validator.js';

function sampleData(
  mutate?: (tabs: Record<string, string[][]>) => void,
): SheetPreviewData {
  const tabs = cloneTabs();
  mutate?.(tabs);
  return parseSheet({
    passengers: tabs['Hành khách'],
    buses: tabs['Xe'],
    rounds: tabs['Round'],
    guides: tabs['Guide'],
    assignments: tabs['Phân công'],
  }).data;
}

const codesOf = (data: SheetPreviewData, ctx = {}) =>
  validateSheet(data, ctx).map((i) => i.code);
const TRIP = { tripStartDate: '20/10/2026', tripEndDate: '22/10/2026' };

describe('validateSheet', () => {
  it('dữ liệu mẫu: không lỗi, chỉ cảnh báo P010 không tham gia', () => {
    const issues = validateSheet(sampleData(), TRIP);
    expect(issues).toEqual([
      expect.objectContaining({
        severity: 'WARNING',
        code: 'PASSENGER_NOT_JOINING',
        row: 11,
      }),
    ]);
  });

  it('trùng mã hành khách → LỖI, báo dòng gốc', () => {
    const data = sampleData((t) =>
      t['Hành khách'].push([
        'p003',
        'Lê Hoàng Cường',
        '0903 456 789',
        'BUS02',
        '',
        'TRUE',
      ]),
    );
    const issue = validateSheet(data).find(
      (i) => i.code === 'PASSENGER_CODE_DUPLICATE',
    );
    expect(issue).toMatchObject({
      severity: 'ERROR',
      row: 12,
      message: 'Mã P003 trùng với dòng 4',
    });
  });

  it('thiếu mã / họ tên hành khách → LỖI', () => {
    const data = sampleData((t) => {
      t['Hành khách'][1][0] = '';
      t['Hành khách'][2][1] = '';
    });
    expect(codesOf(data)).toEqual(
      expect.arrayContaining(['PASSENGER_CODE_EMPTY', 'PASSENGER_NAME_EMPTY']),
    );
  });

  it('SĐT trống / sai → CẢNH BÁO (không chặn)', () => {
    const data = sampleData((t) => {
      t['Hành khách'][7][2] = '';
      t['Hành khách'][8][2] = '090 123';
    });
    const issues = validateSheet(data);
    expect(issues).toContainEqual(
      expect.objectContaining({
        severity: 'WARNING',
        code: 'PASSENGER_PHONE_EMPTY',
        row: 8,
      }),
    );
    expect(issues).toContainEqual(
      expect.objectContaining({
        severity: 'WARNING',
        code: 'PASSENGER_PHONE_INVALID',
        row: 9,
      }),
    );
  });

  it('xe dự kiến không có trong tab Xe → LỖI', () => {
    const data = sampleData((t) => (t['Hành khách'][1][3] = 'BUS09'));
    expect(validateSheet(data)).toContainEqual(
      expect.objectContaining({
        severity: 'ERROR',
        code: 'BUS_NOT_FOUND',
        row: 2,
      }),
    );
  });

  it('trùng mã xe → LỖI', () => {
    const data = sampleData((t) => t['Xe'].push(['bus01', '', '', '']));
    expect(codesOf(data)).toContain('BUS_CODE_DUPLICATE');
  });

  it('biển số trống / trùng (sau chuẩn hóa) → LỖI; sức chứa trống → LỖI', () => {
    const data = sampleData((t) => {
      t['Xe'][1][1] = ''; // BUS01 thiếu biển số
      t['Xe'][3][1] = '29b 234 56'; // BUS03 trùng BUS02 (29B-234.56)
      t['Xe'][2][2] = ''; // BUS02 thiếu sức chứa
    });
    const issues = validateSheet(data);
    expect(issues).toContainEqual(
      expect.objectContaining({ code: 'BUS_PLATE_EMPTY', row: 2 }),
    );
    expect(issues).toContainEqual(
      expect.objectContaining({
        code: 'BUS_PLATE_DUPLICATE',
        row: 4,
        message: 'Biển số 29b 234 56 trùng với dòng 3',
      }),
    );
    expect(issues).toContainEqual(
      expect.objectContaining({
        severity: 'ERROR',
        code: 'BUS_CAPACITY_EMPTY',
        row: 3,
      }),
    );
  });

  it('Không tham gia Round: số Round không có trong tab Round → LỖI', () => {
    const data = sampleData((t) => (t['Hành khách'][1][6] = '2, 7'));
    expect(validateSheet(data)).toContainEqual(
      expect.objectContaining({
        severity: 'ERROR',
        code: 'PASSENGER_EXCUSED_ROUND_UNKNOWN',
        row: 2,
        message:
          'P001 báo không tham gia Round 7 nhưng tab Round không có Round này',
      }),
    );
  });

  it('chuỗi dài hơn cột trong database → FIELD_TOO_LONG', () => {
    const data = sampleData((t) => {
      t['Hành khách'][1][0] = 'P'.repeat(21);
      t['Xe'][1][3] = 'x'.repeat(256);
      t['Round'][1][1] = 'R'.repeat(101);
    });
    const issues = validateSheet(data).filter(
      (i) => i.code === 'FIELD_TOO_LONG',
    );
    expect(issues.map((i) => [i.tab, i.column])).toEqual([
      ['Xe', 'Ghi chú'],
      ['Hành khách', 'Mã'],
      ['Round', 'Tên'],
    ]);
  });

  it('tài xế: SĐT sai → CẢNH BÁO (bỏ qua SĐT); tên quá dài → LỖI', () => {
    const data = sampleData((t) => {
      t['Xe'][1][5] = '123';
      t['Xe'][3][4] = 'T'.repeat(101);
    });
    const issues = validateSheet(data, TRIP);
    expect(issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          severity: 'WARNING',
          code: 'BUS_DRIVER_PHONE_INVALID',
          tab: 'Xe',
          row: 2,
          column: 'SĐT tài xế',
        }),
        expect.objectContaining({
          severity: 'ERROR',
          code: 'FIELD_TOO_LONG',
          row: 4,
          column: 'Tài xế',
        }),
      ]),
    );
    expect(data.buses[0].driverPhone).toBeNull();
  });

  it('khách tham gia vượt sức chứa → CẢNH BÁO (không tính người không tham gia)', () => {
    const data = sampleData((t) => (t['Xe'][3][2] = '2')); // BUS03: P005, P009 tham gia, P010 không
    expect(codesOf(data)).not.toContain('BUS_OVER_CAPACITY');
    const data2 = sampleData((t) => (t['Xe'][3][2] = '1'));
    expect(validateSheet(data2)).toContainEqual(
      expect.objectContaining({
        severity: 'WARNING',
        code: 'BUS_OVER_CAPACITY',
        message: 'BUS03 sức chứa 1 nhưng có 2 khách tham gia',
      }),
    );
  });

  it('Round trùng thứ tự / ngoài thời gian Trip → LỖI', () => {
    const data = sampleData((t) => {
      t['Round'][3][0] = '2';
      t['Round'][3][2] = '25/10/2026 08:00';
    });
    expect(codesOf(data, TRIP)).toEqual(
      expect.arrayContaining(['ROUND_ORDER_DUPLICATE', 'ROUND_OUT_OF_TRIP']),
    );
  });

  it('không truyền ngày Trip thì không kiểm tra ROUND_OUT_OF_TRIP', () => {
    const data = sampleData((t) => (t['Round'][3][2] = '25/12/2030 08:00'));
    expect(codesOf(data)).not.toContain('ROUND_OUT_OF_TRIP');
  });

  it('Guide: email sai, trùng email, thiếu tên → LỖI', () => {
    const data = sampleData((t) => {
      t['Guide'][1][0] = 'tranminh@';
      t['Guide'].push(['LE.LAN@tour.vn', 'Lê Lan 2', '']);
      t['Guide'][2][1] = '';
    });
    expect(codesOf(data)).toEqual(
      expect.arrayContaining([
        'GUIDE_EMAIL_INVALID',
        'GUIDE_EMAIL_DUPLICATE',
        'GUIDE_NAME_EMPTY',
      ]),
    );
  });

  it('Phân công: Guide không có trong tab Guide → LỖI', () => {
    const data = sampleData((t) => (t['Phân công'][1][1] = 'ai.do@tour.vn'));
    expect(validateSheet(data)).toContainEqual(
      expect.objectContaining({
        severity: 'ERROR',
        code: 'ASSIGNMENT_GUIDE_UNKNOWN',
        row: 2,
      }),
    );
  });

  it('Phân công: một Guide hai xe trong cùng Round → LỖI', () => {
    const data = sampleData(
      (t) => (t['Phân công'][2][1] = 'tran.minh@tour.vn'),
    );
    expect(validateSheet(data)).toContainEqual(
      expect.objectContaining({
        code: 'ASSIGNMENT_GUIDE_CONFLICT',
        message: 'tran.minh@tour.vn được giao cả BUS01 và BUS02 trong Round 1',
      }),
    );
  });

  it('cùng Guide nhiều Round khác nhau trên một xe là hợp lệ', () => {
    // le.lan@tour.vn phụ trách BUS02 ở Round 1 và 2 trong dữ liệu mẫu
    expect(codesOf(sampleData())).not.toContain('ASSIGNMENT_GUIDE_CONFLICT');
  });

  it('Phân công: xe không có trong tab Xe → LỖI; ô trống → CẢNH BÁO thiếu Guide', () => {
    const data = sampleData((t) => {
      t['Phân công'].push(['BUS09', 'tran.minh@tour.vn', '', '']);
      t['Phân công'][3][3] = '';
    });
    const issues = validateSheet(data);
    expect(issues).toContainEqual(
      expect.objectContaining({
        severity: 'ERROR',
        code: 'ASSIGNMENT_BUS_UNKNOWN',
      }),
    );
    expect(issues).toContainEqual(
      expect.objectContaining({
        severity: 'WARNING',
        code: 'ASSIGNMENT_MISSING',
        message: 'BUS03 – Trả khách chưa có Guide',
      }),
    );
  });
});

describe('applyGuideAccounts', () => {
  it('gắn trạng thái tài khoản và sinh cảnh báo / lỗi', async () => {
    const data = sampleData();
    const db: Record<string, { role: string; isActive: boolean }> = {
      'tran.minh@tour.vn': { role: 'GUIDE', isActive: true },
      'nguyen.ha@tour.vn': { role: 'GUIDE', isActive: false },
      'vo.khanh@tour.vn': { role: 'ADMIN', isActive: true },
    };
    const issues = await applyGuideAccounts(
      data,
      async (email) => db[email] ?? null,
    );

    expect(data.guides.slice(0, 4).map((g) => g.account)).toEqual([
      'EXISTING',
      'INACTIVE',
      'ADMIN',
      'WILL_CREATE',
    ]);
    const counts = issues.reduce<Record<string, number>>((acc, i) => {
      acc[i.code] = (acc[i.code] ?? 0) + 1;
      return acc;
    }, {});
    expect(counts).toEqual({
      GUIDE_INACTIVE: 1,
      GUIDE_EMAIL_IS_ADMIN: 1,
      GUIDE_WILL_BE_CREATED: 4,
    });
    expect(
      issues.find((i) => i.code === 'GUIDE_EMAIL_IS_ADMIN')?.severity,
    ).toBe('ERROR');
  });
});

describe('sortIssues', () => {
  it('lỗi trước, rồi theo thứ tự tab, rồi số dòng', () => {
    const mk = (severity: 'ERROR' | 'WARNING', tab: string, row: number) => ({
      severity,
      code: 'BUS_NOT_FOUND' as SheetIssueCode,
      tab,
      row,
      message: '',
    });
    const sorted = sortIssues([
      mk('WARNING', 'Hành khách', 2),
      mk('ERROR', 'Phân công', 3),
      mk('ERROR', 'Hành khách', 9),
      mk('ERROR', 'Hành khách', 4),
    ]);
    expect(sorted.map((i) => `${i.severity}:${i.tab}:${i.row}`)).toEqual([
      'ERROR:Hành khách:4',
      'ERROR:Hành khách:9',
      'ERROR:Phân công:3',
      'WARNING:Hành khách:2',
    ]);
  });
});
