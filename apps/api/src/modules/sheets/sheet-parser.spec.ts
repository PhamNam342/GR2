import { SHEET_TABS } from '@tour/shared';
import { cloneTabs } from './__fixtures__/sample-sheet.js';
import { parseSheet, type RawTabs } from './sheet-parser.js';

function toRaw(tabs: Record<string, string[][]>): RawTabs {
  return {
    passengers: tabs['Hành khách'],
    buses: tabs['Xe'],
    rounds: tabs['Round'],
    guides: tabs['Guide'],
    assignments: tabs['Phân công'],
  };
}

describe('parseSheet', () => {
  it('đọc đúng dữ liệu mẫu, không có vấn đề', () => {
    const { data, issues } = parseSheet(toRaw(cloneTabs()));

    expect(issues).toEqual([]);
    expect(data.passengers).toHaveLength(10);
    expect(data.passengers[0]).toEqual({
      row: 2,
      code: 'P001',
      fullName: 'Nguyễn Văn An',
      phone: '0901234567',
      phoneRaw: null,
      busCode: 'BUS01',
      note: null,
      joining: true,
      excusedRounds: [],
    });
    expect(data.passengers[5].excusedRounds).toEqual([2]);
    expect(data.passengers[7].excusedRounds).toEqual([2, 3]);
    expect(data.passengers[9].joining).toBe(false);
    expect(data.buses[2]).toEqual({
      row: 4,
      code: 'BUS03',
      plate: '30A-345.67',
      capacity: 29,
      note: null,
      driverName: 'Đỗ Văn Hùng',
      driverPhone: '0988777666',
      driverPhoneRaw: null,
    });
    expect(data.buses[0]).toMatchObject({
      driverName: 'Phạm Văn Tài',
      driverPhone: '0912345678',
    });
    // Không có tài xế: trống, không cảnh báo
    expect(data.buses[1]).toMatchObject({
      driverName: null,
      driverPhone: null,
    });
    expect(data.rounds[0]).toMatchObject({
      order: 1,
      name: 'Đón khách',
      startAt: '2026-10-19T23:30:00.000Z',
    });
    expect(data.guides[0]).toMatchObject({
      email: 'tran.minh@tour.vn',
      fullName: 'Trần Minh',
      phone: '0911111111',
    });
    expect(data.assignments).toHaveLength(9);
    expect(data.assignments).toContainEqual({
      row: 3,
      busCode: 'BUS02',
      roundOrder: 3,
      guideEmail: 'do.quan@tour.vn',
    });
  });

  it('tìm cột theo tiêu đề: đổi thứ tự, viết khác hoa/dấu, có cột thừa', () => {
    const tabs = cloneTabs();
    tabs['Hành khách'] = [
      ['THAM GIA', 'Cột phụ', 'ho ten', 'SĐT', 'ma', 'Xe'],
      ['x', 'abc', 'Nguyễn Văn An', '901234567', 'p001', 'bus01'],
    ];
    const { data, issues } = parseSheet(toRaw(tabs));

    expect(issues.filter((i) => i.tab === SHEET_TABS.passengers)).toEqual([]);
    expect(data.passengers[0]).toMatchObject({
      code: 'P001',
      fullName: 'Nguyễn Văn An',
      phone: '0901234567',
      busCode: 'BUS01',
      joining: true,
    });
  });

  it('bỏ qua dòng trống, giữ đúng số dòng gốc', () => {
    const tabs = cloneTabs();
    tabs['Hành khách'].splice(2, 0, ['', '  ', '', '', '', '']);
    const { data } = parseSheet(toRaw(tabs));

    expect(data.passengers).toHaveLength(10);
    expect(data.passengers[1]).toMatchObject({ code: 'P002', row: 4 });
  });

  it('thiếu cột bắt buộc → COLUMN_MISSING, không đọc tab đó', () => {
    const tabs = cloneTabs();
    tabs['Hành khách'] = tabs['Hành khách'].map((r) => [r[0], r[2]]); // bỏ cột Họ tên
    const { data, issues } = parseSheet(toRaw(tabs));

    expect(data.passengers).toEqual([]);
    expect(issues).toContainEqual(
      expect.objectContaining({
        severity: 'ERROR',
        code: 'COLUMN_MISSING',
        column: 'Họ tên',
      }),
    );
  });

  it('tab chỉ có tiêu đề → SHEET_TAB_EMPTY', () => {
    const tabs = cloneTabs();
    tabs['Xe'] = [tabs['Xe'][0]];
    const { issues } = parseSheet(toRaw(tabs));
    expect(issues).toContainEqual(
      expect.objectContaining({ code: 'SHEET_TAB_EMPTY', tab: 'Xe' }),
    );
  });

  it('ô sai định dạng: thời gian, thứ tự, sức chứa, tham gia', () => {
    const tabs = cloneTabs();
    tabs['Round'][1][2] = '32/10/2026 06:30';
    tabs['Round'][2][0] = 'hai';
    tabs['Xe'][1][2] = 'bốn lăm';
    tabs['Hành khách'][1][5] = 'chắc vậy';
    const { data, issues } = parseSheet(toRaw(tabs));
    const codes = issues.map((i) => i.code);

    expect(codes).toEqual(
      expect.arrayContaining([
        'ROUND_TIME_INVALID',
        'ROUND_ORDER_INVALID',
        'BUS_CAPACITY_INVALID',
        'PASSENGER_JOINING_INVALID',
      ]),
    );
    expect(data.rounds.map((r) => r.order)).toEqual([1, 3]); // Round sai thứ tự bị bỏ
    expect(data.rounds[0].startAt).toBeNull();
    expect(data.buses[0].capacity).toBeNull();
    expect(data.passengers[0].joining).toBe(true);
  });

  it('Tài xế: cột tùy chọn, nhận tên cột khác ("Lái xe", "SĐT lái xe")', () => {
    const tabs = cloneTabs();
    tabs['Xe'] = [
      ['Mã xe', 'Biển số', 'Sức chứa', 'Lái xe', 'SĐT lái xe'],
      ['BUS01', '29B-123.45', '45', 'Phạm Văn Tài', '912345678'],
      ['BUS02', '29B-234.56', '45', 'Lê Tư', '12345'],
      ['BUS03', '30A-345.67', '29', '', ''],
    ];
    const { data } = parseSheet(toRaw(tabs));
    expect(data.buses[0]).toMatchObject({
      driverName: 'Phạm Văn Tài',
      driverPhone: '0912345678',
    });
    expect(data.buses[1]).toMatchObject({
      driverName: 'Lê Tư',
      driverPhone: null,
      driverPhoneRaw: '12345',
    });

    // Sheet cũ không có cột tài xế vẫn đọc được
    tabs['Xe'] = [
      ['Mã xe', 'Biển số', 'Sức chứa'],
      ['BUS01', '29B-123.45', '45'],
      ['BUS02', '29B-234.56', '45'],
      ['BUS03', '30A-345.67', '29'],
    ];
    const old = parseSheet(toRaw(tabs));
    expect(old.issues).toEqual([]);
    expect(old.data.buses[0]).toMatchObject({
      driverName: null,
      driverPhone: null,
    });
  });

  it('Phân công: tiêu đề cột theo tên Round hoặc "Round N"', () => {
    const tabs = cloneTabs();
    tabs['Phân công'][0] = ['Xe', 'Đón khách', 'Round 2', 'trả KHÁCH'];
    const { data, issues } = parseSheet(toRaw(tabs));

    expect(issues).toEqual([]);
    expect(new Set(data.assignments.map((a) => a.roundOrder))).toEqual(
      new Set([1, 2, 3]),
    );
  });

  it('Phân công: cột không khớp Round nào → ASSIGNMENT_ROUND_UNKNOWN', () => {
    const tabs = cloneTabs();
    tabs['Phân công'][0][3] = '9';
    const { data, issues } = parseSheet(toRaw(tabs));

    expect(issues).toContainEqual(
      expect.objectContaining({
        severity: 'ERROR',
        code: 'ASSIGNMENT_ROUND_UNKNOWN',
        column: '9',
      }),
    );
    expect(data.assignments.every((a) => a.roundOrder !== 3)).toBe(true);
  });

  it('cột "Không tham gia Round" không bắt buộc; giá trị lạ → CẢNH BÁO', () => {
    const tabs = cloneTabs();
    tabs['Hành khách'][2][6] = '2, sáng';
    const { data, issues } = parseSheet(toRaw(tabs));
    expect(data.passengers[1].excusedRounds).toEqual([2]);
    expect(issues).toEqual([
      expect.objectContaining({
        severity: 'WARNING',
        code: 'PASSENGER_EXCUSED_INVALID',
        row: 3,
        column: 'Không tham gia Round',
      }),
    ]);

    const without = cloneTabs();
    without['Hành khách'] = without['Hành khách'].map((r) => r.slice(0, 6));
    const parsed = parseSheet(toRaw(without));
    expect(parsed.issues).toEqual([]);
    expect(
      parsed.data.passengers.every((p) => p.excusedRounds.length === 0),
    ).toBe(true);
  });

  it('vượt giới hạn số dòng → SHEET_TOO_LARGE', () => {
    const tabs = cloneTabs();
    for (let i = 0; i < 2001; i++)
      tabs['Hành khách'].push([`X${i}`, 'A', '', 'BUS01', '', '']);
    const { data, issues } = parseSheet(toRaw(tabs));

    expect(issues).toContainEqual(
      expect.objectContaining({ code: 'SHEET_TOO_LARGE' }),
    );
    expect(data.passengers).toHaveLength(2000);
  });
});
