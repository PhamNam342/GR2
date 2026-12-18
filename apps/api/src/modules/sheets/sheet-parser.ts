import {
  SHEET_TABS,
  type SheetAssignment,
  type SheetBus,
  type SheetGuide,
  type SheetIssue,
  type SheetPassenger,
  type SheetPreviewData,
  type SheetRound,
  type SheetTabKey,
} from '@tour/shared';
import {
  cleanCode,
  cleanEmail,
  cleanText,
  normalizeName,
  normalizePhone,
  parseJoining,
  parsePositiveInteger,
  parseRoundList,
  parseVnDateTime,
} from './sheet-text.util.js';

/** Giới hạn kích thước một Trip (README mục 10) */
export const SHEET_LIMITS = {
  passengers: 2000,
  buses: 50,
  rounds: 30,
  guides: 200,
};

interface ColumnSpec<K extends string> {
  key: K;
  /** Tên hiển thị trong thông báo lỗi */
  label: string;
  /** Các tiêu đề được chấp nhận (so khớp bỏ dấu, không phân biệt hoa thường) */
  aliases: string[];
  required: boolean;
}

const PASSENGER_COLUMNS: ColumnSpec<
  'code' | 'fullName' | 'phone' | 'busCode' | 'note' | 'joining' | 'excused'
>[] = [
  {
    key: 'code',
    label: 'Mã',
    aliases: ['mã', 'mã khách', 'mã hành khách', 'code'],
    required: true,
  },
  {
    key: 'fullName',
    label: 'Họ tên',
    aliases: ['họ tên', 'họ và tên', 'tên', 'họ tên khách'],
    required: true,
  },
  {
    key: 'phone',
    label: 'Số điện thoại',
    aliases: ['số điện thoại', 'sđt', 'điện thoại', 'sdt', 'phone'],
    required: false,
  },
  {
    key: 'busCode',
    label: 'Xe dự kiến',
    aliases: ['xe dự kiến', 'xe', 'mã xe'],
    required: false,
  },
  {
    key: 'note',
    label: 'Ghi chú',
    aliases: ['ghi chú', 'note'],
    required: false,
  },
  {
    key: 'joining',
    label: 'Tham gia',
    aliases: ['tham gia', 'có tham gia'],
    required: false,
  },
  {
    // Cột tùy chọn: Round khách báo trước không tham gia → EXCUSED (docs/database.md mục 4.8)
    key: 'excused',
    label: 'Không tham gia Round',
    aliases: [
      'không tham gia round',
      'round không tham gia',
      'vắng round',
      'nghỉ round',
    ],
    required: false,
  },
];

const BUS_COLUMNS: ColumnSpec<
  'code' | 'plate' | 'capacity' | 'note' | 'driverName' | 'driverPhone'
>[] = [
  {
    key: 'code',
    label: 'Mã xe',
    aliases: ['mã xe', 'mã', 'xe'],
    required: true,
  },
  {
    key: 'plate',
    label: 'Biển số',
    aliases: ['biển số', 'biển số xe'],
    required: false,
  },
  {
    key: 'capacity',
    label: 'Sức chứa',
    aliases: ['sức chứa', 'số chỗ', 'số ghế'],
    required: false,
  },
  {
    key: 'note',
    label: 'Ghi chú',
    aliases: ['ghi chú', 'note'],
    required: false,
  },
  {
    key: 'driverName',
    label: 'Tài xế',
    aliases: [
      'tài xế',
      'lái xe',
      'họ tên tài xế',
      'tên tài xế',
      'tài xế lái xe',
    ],
    required: false,
  },
  {
    key: 'driverPhone',
    label: 'SĐT tài xế',
    aliases: [
      'sđt tài xế',
      'sdt tài xế',
      'số điện thoại tài xế',
      'điện thoại tài xế',
      'sđt lái xe',
      'số điện thoại lái xe',
    ],
    required: false,
  },
];

const ROUND_COLUMNS: ColumnSpec<'order' | 'name' | 'time' | 'note'>[] = [
  {
    key: 'order',
    label: 'Thứ tự',
    aliases: ['thứ tự', 'stt', 'round'],
    required: true,
  },
  {
    key: 'name',
    label: 'Tên',
    aliases: ['tên', 'tên round', 'nội dung'],
    required: false,
  },
  {
    key: 'time',
    label: 'Thời gian',
    aliases: ['thời gian', 'giờ', 'thời điểm'],
    required: true,
  },
  {
    key: 'note',
    label: 'Ghi chú',
    aliases: ['ghi chú', 'note'],
    required: false,
  },
];

const GUIDE_COLUMNS: ColumnSpec<'email' | 'fullName' | 'phone'>[] = [
  {
    key: 'email',
    label: 'Email',
    aliases: ['email', 'e-mail', 'mail'],
    required: true,
  },
  {
    key: 'fullName',
    label: 'Họ tên',
    aliases: ['họ tên', 'họ và tên', 'tên'],
    required: true,
  },
  {
    key: 'phone',
    label: 'Số điện thoại',
    aliases: ['số điện thoại', 'sđt', 'điện thoại', 'sdt'],
    required: false,
  },
];

export interface ParseResult {
  data: SheetPreviewData;
  issues: SheetIssue[];
}

/** Giá trị thô từng tab (đã khớp tên); tab không có thì không có key */
export type RawTabs = Partial<Record<SheetTabKey, string[][]>>;

/**
 * Chuyển giá trị thô của 5 tab thành dữ liệu đã chuẩn hóa (README mục 4, 6).
 * Lỗi định dạng từng ô được báo ở đây; lỗi liên quan nhiều dòng / nhiều tab do SheetValidator báo.
 */
export function parseSheet(raw: RawTabs): ParseResult {
  const issues: SheetIssue[] = [];
  const passengers = parsePassengers(raw.passengers, issues);
  const buses = parseBuses(raw.buses, issues);
  const rounds = parseRounds(raw.rounds, issues);
  const guides = parseGuides(raw.guides, issues);
  const assignments = parseAssignments(raw.assignments, rounds, issues);
  return { data: { passengers, buses, rounds, guides, assignments }, issues };
}

function parsePassengers(
  values: string[][] | undefined,
  issues: SheetIssue[],
): SheetPassenger[] {
  const table = readTable('passengers', values, PASSENGER_COLUMNS, issues);
  if (!table) return [];
  const tab = SHEET_TABS.passengers;

  return limitRows(
    table.rows,
    SHEET_LIMITS.passengers,
    'passengers',
    issues,
  ).map(({ row, get }) => {
    const phone = normalizePhone(get('phone'));
    let joining = parseJoining(get('joining'));
    if (joining === null) {
      issues.push({
        severity: 'WARNING',
        code: 'PASSENGER_JOINING_INVALID',
        tab,
        row,
        column: table.headerOf('joining'),
        message: `Giá trị "${get('joining')}" không hiểu được, coi là có tham gia`,
      });
      joining = true;
    }
    const excused = parseRoundList(get('excused'));
    if (excused.invalid.length > 0) {
      issues.push({
        severity: 'WARNING',
        code: 'PASSENGER_EXCUSED_INVALID',
        tab,
        row,
        column: table.headerOf('excused'),
        message: `Không hiểu "${excused.invalid.join(', ')}" trong cột Không tham gia Round (ví dụ đúng: 2, 3), bỏ qua phần này`,
      });
    }
    return {
      row,
      code: cleanCode(get('code')) ?? '',
      fullName: cleanText(get('fullName')) ?? '',
      phone: phone.phone,
      phoneRaw: phone.valid ? null : phone.raw,
      busCode: cleanCode(get('busCode')),
      note: cleanText(get('note')),
      joining,
      excusedRounds: excused.orders,
    };
  });
}

function parseBuses(
  values: string[][] | undefined,
  issues: SheetIssue[],
): SheetBus[] {
  const table = readTable('buses', values, BUS_COLUMNS, issues);
  if (!table) return [];

  return limitRows(table.rows, SHEET_LIMITS.buses, 'buses', issues).map(
    ({ row, get }) => {
      const capacityText = cleanText(get('capacity'));
      const capacity = parsePositiveInteger(get('capacity'));
      if (capacityText && capacity === null) {
        issues.push({
          severity: 'WARNING',
          code: 'BUS_CAPACITY_INVALID',
          tab: SHEET_TABS.buses,
          row,
          column: table.headerOf('capacity'),
          message: `Sức chứa "${capacityText}" không phải số nguyên dương, bỏ qua`,
        });
      }
      const driverPhone = normalizePhone(get('driverPhone'));
      return {
        row,
        code: cleanCode(get('code')) ?? '',
        plate: cleanText(get('plate')),
        capacity,
        note: cleanText(get('note')),
        driverName: cleanText(get('driverName')),
        driverPhone: driverPhone.phone,
        driverPhoneRaw: driverPhone.valid ? null : driverPhone.raw,
      };
    },
  );
}

function parseRounds(
  values: string[][] | undefined,
  issues: SheetIssue[],
): SheetRound[] {
  const table = readTable('rounds', values, ROUND_COLUMNS, issues);
  if (!table) return [];
  const tab = SHEET_TABS.rounds;
  const result: SheetRound[] = [];

  for (const { row, get } of limitRows(
    table.rows,
    SHEET_LIMITS.rounds,
    'rounds',
    issues,
  )) {
    const orderText = cleanText(get('order'));
    const order = parsePositiveInteger(get('order'));
    if (order === null) {
      issues.push({
        severity: 'ERROR',
        code: 'ROUND_ORDER_INVALID',
        tab,
        row,
        column: table.headerOf('order'),
        message: orderText
          ? `Thứ tự "${orderText}" phải là số nguyên dương`
          : 'Thiếu thứ tự Round',
      });
      continue;
    }

    const startAtRaw = cleanText(get('time'));
    const startAt = parseVnDateTime(get('time'));
    if (!startAt) {
      issues.push({
        severity: 'ERROR',
        code: 'ROUND_TIME_INVALID',
        tab,
        row,
        column: table.headerOf('time'),
        message: startAtRaw
          ? `Thời gian "${startAtRaw}" không đúng định dạng dd/MM/yyyy HH:mm`
          : `Round ${order} chưa có thời gian`,
      });
    }

    result.push({
      row,
      order,
      name: cleanText(get('name')) ?? `Round ${order}`,
      startAt,
      startAtRaw,
      note: cleanText(get('note')),
    });
  }
  return result.sort((a, b) => a.order - b.order);
}

function parseGuides(
  values: string[][] | undefined,
  issues: SheetIssue[],
): SheetGuide[] {
  const table = readTable('guides', values, GUIDE_COLUMNS, issues);
  if (!table) return [];

  return limitRows(table.rows, SHEET_LIMITS.guides, 'guides', issues).map(
    ({ row, get }) => ({
      row,
      email: cleanEmail(get('email')) ?? '',
      fullName: cleanText(get('fullName')) ?? '',
      phone: normalizePhone(get('phone')).phone,
      account: 'UNKNOWN' as const,
    }),
  );
}

/**
 * Tab "Phân công" dạng ma trận: cột đầu là Xe, mỗi cột sau là một Round
 * (tiêu đề = thứ tự, tên Round hoặc "Round N"), ô là email Guide.
 */
function parseAssignments(
  values: string[][] | undefined,
  rounds: SheetRound[],
  issues: SheetIssue[],
): SheetAssignment[] {
  if (!values || values.length === 0) return [];
  const tab = SHEET_TABS.assignments;
  const header = values[0] ?? [];

  const busColumn = Math.max(
    0,
    header.findIndex((h) =>
      ['xe', 'ma xe', 'bus'].includes(normalizeName(h ?? '')),
    ),
  );

  const roundColumns: Array<{ index: number; order: number }> = [];
  header.forEach((title, index) => {
    if (index === busColumn || !cleanText(title)) return;
    const round = matchRound(title, rounds);
    if (round) {
      roundColumns.push({ index, order: round.order });
    } else {
      issues.push({
        severity: 'ERROR',
        code: 'ASSIGNMENT_ROUND_UNKNOWN',
        tab,
        row: 1,
        column: title,
        message: `Cột "${title}" không khớp Round nào trong tab ${SHEET_TABS.rounds}`,
      });
    }
  });

  const result: SheetAssignment[] = [];
  values.slice(1).forEach((cells, i) => {
    const row = i + 2;
    if (cells.every((c) => !cleanText(c))) return;
    const busCode = cleanCode(cells[busColumn]);
    if (!busCode) {
      issues.push({
        severity: 'ERROR',
        code: 'ASSIGNMENT_BUS_UNKNOWN',
        tab,
        row,
        column: header[busColumn] || 'Xe',
        message: 'Dòng phân công thiếu mã xe',
      });
      return;
    }
    for (const { index, order } of roundColumns) {
      const guideEmail = cleanEmail(cells[index]);
      if (guideEmail)
        result.push({ row, busCode, roundOrder: order, guideEmail });
    }
  });
  return result;
}

function matchRound(
  title: string,
  rounds: SheetRound[],
): SheetRound | undefined {
  const key = normalizeName(title);
  const numeric = /^(?:round\s*)?(\d+)$/.exec(key);
  if (numeric) return rounds.find((r) => r.order === Number(numeric[1]));
  return rounds.find((r) => normalizeName(r.name) === key);
}

interface TableRow<K extends string> {
  row: number;
  get: (key: K) => string | undefined;
}

/**
 * Đọc bảng có dòng tiêu đề: tìm cột theo tiêu đề, bỏ dòng trống.
 * Thiếu cột bắt buộc → báo COLUMN_MISSING và trả null (không đọc tab đó).
 */
function readTable<K extends string>(
  tabKey: SheetTabKey,
  values: string[][] | undefined,
  specs: ColumnSpec<K>[],
  issues: SheetIssue[],
): { rows: TableRow<K>[]; headerOf: (key: K) => string } | null {
  const tab = SHEET_TABS[tabKey];
  if (!values) return null; // thiếu tab – SheetsService đã báo SHEET_TAB_MISSING

  const header = (values[0] ?? []).map((h) => normalizeName(h ?? ''));
  const indexOf = new Map<K, number>();
  const headerText = new Map<K, string>();
  for (const spec of specs) {
    const aliases = spec.aliases.map(normalizeName);
    const index = header.findIndex((h) => aliases.includes(h));
    if (index >= 0) {
      indexOf.set(spec.key, index);
      headerText.set(spec.key, values[0][index]);
    } else if (spec.required) {
      issues.push({
        severity: 'ERROR',
        code: 'COLUMN_MISSING',
        tab,
        row: 1,
        column: spec.label,
        message: `Tab ${tab} thiếu cột "${spec.label}"`,
      });
    }
  }
  if (specs.some((s) => s.required && !indexOf.has(s.key))) return null;

  const rows: TableRow<K>[] = [];
  values.slice(1).forEach((cells, i) => {
    if (cells.every((c) => !cleanText(c))) return;
    rows.push({
      row: i + 2,
      get: (key) => {
        const index = indexOf.get(key);
        return index === undefined ? undefined : cells[index];
      },
    });
  });

  if (rows.length === 0) {
    issues.push({
      severity: 'ERROR',
      code: 'SHEET_TAB_EMPTY',
      tab,
      message: `Tab ${tab} chưa có dữ liệu`,
    });
  }

  const labelOf = new Map(specs.map((s) => [s.key, s.label]));
  return {
    rows,
    headerOf: (key) => headerText.get(key) ?? labelOf.get(key) ?? key,
  };
}

function limitRows<T>(
  rows: T[],
  limit: number,
  tabKey: SheetTabKey,
  issues: SheetIssue[],
): T[] {
  if (rows.length <= limit) return rows;
  issues.push({
    severity: 'ERROR',
    code: 'SHEET_TOO_LARGE',
    tab: SHEET_TABS[tabKey],
    message: `Tab ${SHEET_TABS[tabKey]} có ${rows.length} dòng, vượt giới hạn ${limit}`,
  });
  return rows.slice(0, limit);
}
