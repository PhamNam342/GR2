import {
  SHEET_TABS,
  type GuideAccountStatus,
  type SheetIssue,
  type SheetPreviewData,
} from '@tour/shared';
import {
  isValidEmail,
  normalizePlate,
  parseVnDateRange,
} from './sheet-text.util.js';

/**
 * Độ dài tối đa theo kiểu cột trong database (docs/database.md mục 4).
 * Kiểm tra ngay khi đọc Sheet để lỗi hiện ở bước 2a thay vì lỗi database khi tạo Trip.
 */
export const FIELD_MAX = {
  passengerCode: 20,
  passengerName: 100,
  busCode: 10,
  plate: 20,
  roundName: 100,
  guideName: 100,
  driverName: 100,
  email: 255,
  note: 255,
} as const;

export interface ValidationContext {
  /** Ngày bắt đầu / kết thúc của Trip ở bước 1 ("dd/MM/yyyy" hoặc "yyyy-MM-dd") */
  tripStartDate?: string;
  tripEndDate?: string;
}

const T = SHEET_TABS;

/**
 * Kiểm tra liên dòng, liên tab (README mục 7). Hàm thuần: không gọi Google, không gọi DB,
 * nên dùng lại nguyên vẹn khi "Tạo Trip" kiểm tra lại dữ liệu client gửi lên.
 */
export function validateSheet(
  data: SheetPreviewData,
  ctx: ValidationContext = {},
): SheetIssue[] {
  const issues: SheetIssue[] = [];
  const error = (i: Omit<SheetIssue, 'severity'>) =>
    issues.push({ severity: 'ERROR', ...i });
  const warn = (i: Omit<SheetIssue, 'severity'>) =>
    issues.push({ severity: 'WARNING', ...i });

  const tooLong = (
    value: string | null,
    max: number,
    where: { tab: string; row: number; column: string },
  ) => {
    if (value && value.length > max) {
      error({
        code: 'FIELD_TOO_LONG',
        ...where,
        message: `${where.column} dài ${value.length} ký tự, tối đa ${max}`,
      });
    }
  };

  // ---- Xe ----
  const busRows = new Map<string, number>();
  const plateRows = new Map<string, number>();
  for (const bus of data.buses) {
    const at = (column: string) => ({ tab: T.buses, row: bus.row, column });
    tooLong(bus.code, FIELD_MAX.busCode, at('Mã xe'));
    tooLong(bus.note, FIELD_MAX.note, at('Ghi chú'));
    tooLong(bus.driverName ?? null, FIELD_MAX.driverName, at('Tài xế'));
    if (bus.driverPhoneRaw) {
      warn({
        code: 'BUS_DRIVER_PHONE_INVALID',
        ...at('SĐT tài xế'),
        message: `${bus.code || `Dòng ${bus.row}`}: SĐT tài xế "${bus.driverPhoneRaw}" không hợp lệ, bỏ qua`,
      });
    }
    const plate = normalizePlate(bus.plate);
    if (!plate) {
      error({
        code: 'BUS_PLATE_EMPTY',
        ...at('Biển số'),
        message: `${bus.code || `Dòng ${bus.row}`} thiếu biển số (bắt buộc để nhận ra xe giữa các Trip)`,
      });
    } else {
      tooLong(plate, FIELD_MAX.plate, at('Biển số'));
      const firstPlate = plateRows.get(plate);
      if (firstPlate !== undefined) {
        error({
          code: 'BUS_PLATE_DUPLICATE',
          ...at('Biển số'),
          message: `Biển số ${bus.plate} trùng với dòng ${firstPlate}`,
        });
      } else {
        plateRows.set(plate, bus.row);
      }
    }
    if (bus.capacity === null) {
      error({
        code: 'BUS_CAPACITY_EMPTY',
        ...at('Sức chứa'),
        message: `${bus.code || `Dòng ${bus.row}`} chưa có sức chứa (số nguyên dương)`,
      });
    }
    if (!bus.code) {
      error({
        code: 'BUS_CODE_EMPTY',
        tab: T.buses,
        row: bus.row,
        column: 'Mã xe',
        message: 'Thiếu mã xe',
      });
      continue;
    }
    const first = busRows.get(bus.code);
    if (first !== undefined) {
      error({
        code: 'BUS_CODE_DUPLICATE',
        tab: T.buses,
        row: bus.row,
        column: 'Mã xe',
        message: `Mã xe ${bus.code} trùng với dòng ${first}`,
      });
    } else {
      busRows.set(bus.code, bus.row);
    }
  }

  // ---- Hành khách ----
  const passengerRows = new Map<string, number>();
  const joiningPerBus = new Map<string, number>();
  const roundOrders = new Set(data.rounds.map((r) => r.order));
  for (const p of data.passengers) {
    const label = p.code || `Dòng ${p.row}`;
    const at = (column: string) => ({ tab: T.passengers, row: p.row, column });
    tooLong(p.code, FIELD_MAX.passengerCode, at('Mã'));
    tooLong(p.fullName, FIELD_MAX.passengerName, at('Họ tên'));
    tooLong(p.note, FIELD_MAX.note, at('Ghi chú'));
    const unknownRounds = (p.excusedRounds ?? []).filter(
      (o) => !roundOrders.has(o),
    );
    if (unknownRounds.length > 0 && data.rounds.length > 0) {
      error({
        code: 'PASSENGER_EXCUSED_ROUND_UNKNOWN',
        ...at('Không tham gia Round'),
        message: `${label} báo không tham gia Round ${unknownRounds.join(', ')} nhưng tab ${T.rounds} không có Round này`,
      });
    }
    if (!p.code) {
      error({
        code: 'PASSENGER_CODE_EMPTY',
        tab: T.passengers,
        row: p.row,
        column: 'Mã',
        message: 'Thiếu mã hành khách',
      });
    } else {
      const first = passengerRows.get(p.code);
      if (first !== undefined) {
        error({
          code: 'PASSENGER_CODE_DUPLICATE',
          tab: T.passengers,
          row: p.row,
          column: 'Mã',
          message: `Mã ${p.code} trùng với dòng ${first}`,
        });
      } else {
        passengerRows.set(p.code, p.row);
      }
    }
    if (!p.fullName) {
      error({
        code: 'PASSENGER_NAME_EMPTY',
        tab: T.passengers,
        row: p.row,
        column: 'Họ tên',
        message: `${label} thiếu họ tên`,
      });
    }
    if (p.busCode && busRows.size > 0 && !busRows.has(p.busCode)) {
      error({
        code: 'BUS_NOT_FOUND',
        tab: T.passengers,
        row: p.row,
        column: 'Xe dự kiến',
        message: `${label} xếp xe ${p.busCode} nhưng tab ${T.buses} không có xe này`,
      });
    }
    if (p.phoneRaw) {
      warn({
        code: 'PASSENGER_PHONE_INVALID',
        tab: T.passengers,
        row: p.row,
        column: 'Số điện thoại',
        message: `${label}: số điện thoại "${p.phoneRaw}" không hợp lệ`,
      });
    } else if (!p.phone) {
      warn({
        code: 'PASSENGER_PHONE_EMPTY',
        tab: T.passengers,
        row: p.row,
        column: 'Số điện thoại',
        message: `${label} chưa có số điện thoại`,
      });
    }
    if (!p.joining) {
      warn({
        code: 'PASSENGER_NOT_JOINING',
        tab: T.passengers,
        row: p.row,
        column: 'Tham gia',
        message: `${label} không tham gia (sẽ bỏ chọn ở bước Xem lại)`,
      });
    } else if (p.busCode) {
      joiningPerBus.set(p.busCode, (joiningPerBus.get(p.busCode) ?? 0) + 1);
    } else {
      // Cảnh báo khi đọc Sheet (sửa được ở bước 3); khi "Tạo Trip" thành LỖI
      // vì round_attendance cần biết xe của khách (CHK_round_attendance_bus_required)
      warn({
        code: 'PASSENGER_BUS_EMPTY',
        tab: T.passengers,
        row: p.row,
        column: 'Xe dự kiến',
        message: `${label} tham gia nhưng chưa được xếp xe`,
      });
    }
  }

  for (const bus of data.buses) {
    const count = joiningPerBus.get(bus.code) ?? 0;
    if (bus.capacity !== null && count > bus.capacity) {
      warn({
        code: 'BUS_OVER_CAPACITY',
        tab: T.buses,
        row: bus.row,
        column: 'Sức chứa',
        message: `${bus.code} sức chứa ${bus.capacity} nhưng có ${count} khách tham gia`,
      });
    }
  }

  // ---- Round ----
  const roundRows = new Map<number, number>();
  const tripStart = parseVnDateRange(ctx.tripStartDate, 'start');
  const tripEnd = parseVnDateRange(ctx.tripEndDate, 'end');
  for (const round of data.rounds) {
    tooLong(round.name, FIELD_MAX.roundName, {
      tab: T.rounds,
      row: round.row,
      column: 'Tên',
    });
    tooLong(round.note, FIELD_MAX.note, {
      tab: T.rounds,
      row: round.row,
      column: 'Ghi chú',
    });
    const first = roundRows.get(round.order);
    if (first !== undefined) {
      error({
        code: 'ROUND_ORDER_DUPLICATE',
        tab: T.rounds,
        row: round.row,
        column: 'Thứ tự',
        message: `Thứ tự ${round.order} trùng với dòng ${first}`,
      });
    } else {
      roundRows.set(round.order, round.row);
    }
    if (round.startAt) {
      const at = new Date(round.startAt).getTime();
      if (
        (tripStart !== null && at < tripStart) ||
        (tripEnd !== null && at > tripEnd)
      ) {
        error({
          code: 'ROUND_OUT_OF_TRIP',
          tab: T.rounds,
          row: round.row,
          column: 'Thời gian',
          message: `${round.name} (${round.startAtRaw}) nằm ngoài thời gian Trip ${ctx.tripStartDate ?? '…'} – ${ctx.tripEndDate ?? '…'}`,
        });
      }
    }
  }

  // ---- Guide ----
  const guideRows = new Map<string, number>();
  for (const g of data.guides) {
    if (!g.email || !isValidEmail(g.email)) {
      error({
        code: 'GUIDE_EMAIL_INVALID',
        tab: T.guides,
        row: g.row,
        column: 'Email',
        message: g.email
          ? `Email "${g.email}" không hợp lệ`
          : 'Thiếu email Guide',
      });
      continue;
    }
    const first = guideRows.get(g.email);
    if (first !== undefined) {
      error({
        code: 'GUIDE_EMAIL_DUPLICATE',
        tab: T.guides,
        row: g.row,
        column: 'Email',
        message: `Email ${g.email} trùng với dòng ${first}`,
      });
    } else {
      guideRows.set(g.email, g.row);
    }
    tooLong(g.email, FIELD_MAX.email, {
      tab: T.guides,
      row: g.row,
      column: 'Email',
    });
    tooLong(g.fullName, FIELD_MAX.guideName, {
      tab: T.guides,
      row: g.row,
      column: 'Họ tên',
    });
    if (!g.fullName) {
      error({
        code: 'GUIDE_NAME_EMPTY',
        tab: T.guides,
        row: g.row,
        column: 'Họ tên',
        message: `${g.email} thiếu họ tên`,
      });
    }
  }

  // ---- Phân công ----
  const taken = new Map<string, string>(); // `${round}|${email}` → busCode
  const assigned = new Set<string>(); // `${bus}|${round}`
  for (const a of data.assignments) {
    if (!busRows.has(a.busCode)) {
      error({
        code: 'ASSIGNMENT_BUS_UNKNOWN',
        tab: T.assignments,
        row: a.row,
        column: 'Xe',
        message: `Xe ${a.busCode} không có trong tab ${T.buses}`,
      });
      continue;
    }
    const slot = `${a.busCode}|${a.roundOrder}`;
    assigned.add(slot);
    if (!guideRows.has(a.guideEmail)) {
      error({
        code: 'ASSIGNMENT_GUIDE_UNKNOWN',
        tab: T.assignments,
        row: a.row,
        column: String(a.roundOrder),
        message: `${a.busCode} – Round ${a.roundOrder}: "${a.guideEmail}" không có trong tab ${T.guides}`,
      });
      continue;
    }
    const key = `${a.roundOrder}|${a.guideEmail}`;
    const otherBus = taken.get(key);
    if (otherBus && otherBus !== a.busCode) {
      error({
        code: 'ASSIGNMENT_GUIDE_CONFLICT',
        tab: T.assignments,
        row: a.row,
        column: String(a.roundOrder),
        message: `${a.guideEmail} được giao cả ${otherBus} và ${a.busCode} trong Round ${a.roundOrder}`,
      });
    } else {
      taken.set(key, a.busCode);
    }
  }

  for (const bus of data.buses) {
    if (!bus.code || busRows.get(bus.code) !== bus.row) continue;
    for (const round of data.rounds) {
      if (!assigned.has(`${bus.code}|${round.order}`)) {
        warn({
          code: 'ASSIGNMENT_MISSING',
          tab: T.assignments,
          message: `${bus.code} – ${round.name} chưa có Guide`,
        });
      }
    }
  }

  return issues;
}

/**
 * Gắn trạng thái tài khoản cho từng Guide và sinh cảnh báo / lỗi tương ứng (README mục 9).
 * `lookup` trả về null nếu email chưa có tài khoản.
 */
export async function applyGuideAccounts(
  data: SheetPreviewData,
  lookup: (
    email: string,
  ) => Promise<{ role: string; isActive: boolean } | null>,
): Promise<SheetIssue[]> {
  const issues: SheetIssue[] = [];
  for (const guide of data.guides) {
    if (!guide.email || !isValidEmail(guide.email)) continue;
    const user = await lookup(guide.email);
    let status: GuideAccountStatus;
    if (!user) status = 'WILL_CREATE';
    else if (user.role === 'ADMIN') status = 'ADMIN';
    else if (!user.isActive) status = 'INACTIVE';
    else status = 'EXISTING';
    guide.account = status;

    const base = { tab: T.guides, row: guide.row, column: 'Email' };
    if (status === 'ADMIN') {
      issues.push({
        severity: 'ERROR',
        code: 'GUIDE_EMAIL_IS_ADMIN',
        ...base,
        message: `${guide.email} là tài khoản Admin, không thể làm Guide`,
      });
    } else if (status === 'WILL_CREATE') {
      issues.push({
        severity: 'WARNING',
        code: 'GUIDE_WILL_BE_CREATED',
        ...base,
        message: `${guide.email} chưa có tài khoản, sẽ được tạo khi bấm "Tạo Trip"`,
      });
    } else if (status === 'INACTIVE') {
      issues.push({
        severity: 'WARNING',
        code: 'GUIDE_INACTIVE',
        ...base,
        message: `Tài khoản ${guide.email} đang bị khóa, sẽ được mở lại khi tạo Trip`,
      });
    }
  }
  return issues;
}

const TAB_ORDER: string[] = [
  T.passengers,
  T.buses,
  T.rounds,
  T.guides,
  T.assignments,
];

/** Lỗi trước, rồi theo thứ tự tab, rồi số dòng */
export function sortIssues(issues: SheetIssue[]): SheetIssue[] {
  const tabRank = (tab?: string) => {
    const i = tab ? TAB_ORDER.indexOf(tab) : -1;
    return i === -1 ? -1 : i;
  };
  return [...issues].sort(
    (a, b) =>
      (a.severity === b.severity ? 0 : a.severity === 'ERROR' ? -1 : 1) ||
      tabRank(a.tab) - tabRank(b.tab) ||
      (a.row ?? 0) - (b.row ?? 0),
  );
}
