/**
 * Kiểu dữ liệu dùng chung cho luồng nhập Trip từ Google Sheet
 * (apps/api/src/modules/sheets/README.md). API trả về, Admin Web hiển thị.
 */

/** Tên 5 tab bắt buộc trong Sheet (so khớp không phân biệt hoa thường, dấu) */
export const SHEET_TABS = {
  passengers: 'Hành khách',
  buses: 'Xe',
  rounds: 'Round',
  guides: 'Guide',
  assignments: 'Phân công',
} as const;

export type SheetTabKey = keyof typeof SHEET_TABS;

export type SheetIssueSeverity = 'ERROR' | 'WARNING';

export type SheetIssueCode =
  // Cấu trúc
  | 'SHEET_TAB_MISSING'
  | 'SHEET_TAB_EMPTY'
  | 'COLUMN_MISSING'
  | 'SHEET_TOO_LARGE'
  // Hành khách
  | 'PASSENGER_CODE_EMPTY'
  | 'PASSENGER_NAME_EMPTY'
  | 'PASSENGER_CODE_DUPLICATE'
  | 'PASSENGER_PHONE_EMPTY'
  | 'PASSENGER_PHONE_INVALID'
  | 'PASSENGER_NOT_JOINING'
  | 'PASSENGER_JOINING_INVALID'
  | 'PASSENGER_EXCUSED_INVALID'
  | 'PASSENGER_EXCUSED_ROUND_UNKNOWN'
  | 'PASSENGER_BUS_EMPTY'
  // Xe
  | 'BUS_CODE_EMPTY'
  | 'BUS_CODE_DUPLICATE'
  | 'BUS_NOT_FOUND'
  | 'BUS_CAPACITY_INVALID'
  | 'BUS_DRIVER_PHONE_INVALID'
  | 'BUS_CAPACITY_EMPTY'
  | 'BUS_PLATE_EMPTY'
  | 'BUS_PLATE_DUPLICATE'
  | 'BUS_OVER_CAPACITY'
  // Round
  | 'ROUND_ORDER_INVALID'
  | 'ROUND_ORDER_DUPLICATE'
  | 'ROUND_TIME_INVALID'
  | 'ROUND_OUT_OF_TRIP'
  // Guide
  | 'GUIDE_EMAIL_INVALID'
  | 'GUIDE_EMAIL_DUPLICATE'
  | 'GUIDE_NAME_EMPTY'
  | 'GUIDE_EMAIL_IS_ADMIN'
  | 'GUIDE_WILL_BE_CREATED'
  | 'GUIDE_INACTIVE'
  // Phân công
  | 'ASSIGNMENT_ROUND_UNKNOWN'
  | 'ASSIGNMENT_BUS_UNKNOWN'
  | 'ASSIGNMENT_GUIDE_UNKNOWN'
  | 'ASSIGNMENT_GUIDE_CONFLICT'
  | 'ASSIGNMENT_MISSING'
  // Chung
  | 'FIELD_TOO_LONG'
  // Thông tin Trip (chỉ khi lưu – POST /api/trips)
  | 'TRIP_NAME_EMPTY'
  | 'TRIP_CODE_EMPTY'
  | 'TRIP_CODE_DUPLICATE'
  | 'TRIP_DATE_INVALID'
  | 'TRIP_SHEET_URL_INVALID'
  | 'TRIP_SHEET_DUPLICATE'
  | 'TRIP_NO_JOINING_PASSENGER';

export interface SheetIssue {
  severity: SheetIssueSeverity;
  code: SheetIssueCode;
  /** Tên tab như trong Sheet, ví dụ "Hành khách" */
  tab?: string;
  /** Số dòng trên Sheet (dòng 1 là tiêu đề) */
  row?: number;
  /** Tên cột như trong Sheet */
  column?: string;
  message: string;
}

export interface SheetPassenger {
  row: number;
  code: string;
  fullName: string;
  /** Đã chuẩn hóa 10 số bắt đầu bằng 0; null nếu trống */
  phone: string | null;
  /** Giá trị gốc khi SĐT sai định dạng, để hiển thị lại cho Admin */
  phoneRaw: string | null;
  busCode: string | null;
  note: string | null;
  joining: boolean;
  /**
   * Thứ tự các Round khách báo không tham gia (cột tùy chọn "Không tham gia Round",
   * ví dụ "2, 3"). Khi tạo Trip → EXCUSED ở các Round đó (docs/database.md mục 4.8).
   * Không tham gia cả chuyến thì dùng `joining = false`.
   */
  excusedRounds: number[];
}

export interface SheetBus {
  row: number;
  code: string;
  plate: string | null;
  capacity: number | null;
  note: string | null;
  /** Tài xế (tùy chọn) */
  driverName?: string | null;
  /** SĐT tài xế đã chuẩn hóa (0xxxxxxxxx); null nếu trống hoặc sai */
  driverPhone?: string | null;
  /** Giá trị gốc khi SĐT tài xế sai định dạng */
  driverPhoneRaw?: string | null;
}

export interface SheetRound {
  row: number;
  order: number;
  name: string;
  /** ISO 8601 (UTC); null nếu sai định dạng */
  startAt: string | null;
  /** Giá trị gốc trong Sheet, ví dụ "20/10/2026 06:30" */
  startAtRaw: string | null;
  note: string | null;
}

/**
 * EXISTING: đã có tài khoản Guide đang hoạt động
 * WILL_CREATE: chưa có, sẽ tạo khi bấm "Tạo Trip"
 * INACTIVE: có nhưng đang bị khóa, sẽ mở lại
 * ADMIN: email thuộc tài khoản Admin (lỗi)
 * UNKNOWN: chưa kiểm tra (chạy ngoài API, không có database)
 */
export type GuideAccountStatus = 'EXISTING' | 'WILL_CREATE' | 'INACTIVE' | 'ADMIN' | 'UNKNOWN';

export interface SheetGuide {
  row: number;
  email: string;
  fullName: string;
  phone: string | null;
  account: GuideAccountStatus;
}

export interface SheetAssignment {
  row: number;
  busCode: string;
  roundOrder: number;
  guideEmail: string;
}

export interface SheetPreviewData {
  passengers: SheetPassenger[];
  buses: SheetBus[];
  rounds: SheetRound[];
  guides: SheetGuide[];
  assignments: SheetAssignment[];
}

export interface SheetPreviewSummary {
  passengers: number;
  joining: number;
  buses: number;
  rounds: number;
  guides: number;
  assignments: number;
  errors: number;
  warnings: number;
}

export interface SheetPreviewResponse {
  sheet: {
    spreadsheetId: string;
    title: string;
    /** ISO 8601 – thời điểm đọc */
    readAt: string;
  };
  summary: SheetPreviewSummary;
  data: SheetPreviewData;
  /** Sắp xếp: lỗi trước, rồi theo tab và số dòng */
  issues: SheetIssue[];
}

/** Lỗi khi không đọc được Sheet (HTTP 422/503) */
export type SheetReadErrorCode =
  | 'SHEET_URL_INVALID'
  | 'SHEET_NOT_CONFIGURED'
  | 'SHEET_AUTH_FAILED'
  | 'SHEET_NOT_SHARED'
  | 'SHEET_NOT_FOUND'
  | 'SHEET_RATE_LIMITED'
  | 'SHEET_TIMEOUT'
  | 'SHEET_READ_FAILED';

/**
 * Tài khoản Guide vừa tạo khi tạo Trip – mật khẩu gửi thẳng vào email người đó,
 * không trả về cho Admin (modules/users/README.md mục 2).
 */
export interface CreatedGuideAccount {
  email: string;
  fullName: string;
  /** false: gửi email lỗi – Admin vào Tài khoản → "Gửi mật khẩu mới qua email" */
  emailSent: boolean;
}

/** Kết quả POST /api/trips, PUT /api/trips/:id/draft, POST /api/trips/:id/publish */
export interface CreateTripResponse {
  tripId: string;
  status: 'DRAFT' | 'READY';
  code: string | null;
  /** true khi trả lại kết quả của request trước cùng Idempotency-Key (không có mật khẩu) */
  replayed?: boolean;
  counts?: {
    passengers: number;
    buses: number;
    rounds: number;
    assignments: number;
    attendanceRows: number;
    excused: number;
  };
  createdGuides: CreatedGuideAccount[];
  reactivatedGuides: string[];
  /**
   * Chỉ có khi tạo Trip KHÔNG kèm link Sheet (nhập thủ công): hệ thống tự tạo Google Sheet.
   * Tạo Sheet lỗi không làm hỏng Trip – Admin thử lại bằng POST /api/trips/:id/sheet.
   */
  sheet?: TripSheetResult;
}

/**
 * CREATED: đã tạo Sheet và lưu link vào Trip
 * FAILED: Google từ chối / lỗi mạng – Trip vẫn được tạo, thử lại sau
 * NOT_CONFIGURED: chưa cấu hình service account
 */
export type TripSheetStatus = 'CREATED' | 'FAILED' | 'NOT_CONFIGURED';

export interface TripSheetResult {
  status: TripSheetStatus;
  url?: string;
  message?: string;
}

/** Lỗi 422 khi "Tạo Trip" mà dữ liệu còn lỗi */
export interface CreateTripErrorBody {
  statusCode: 422;
  code: 'TRIP_INVALID';
  message: string;
  issues: SheetIssue[];
}

/**
 * Body của POST /api/trips (giai đoạn 2, README module sheets mục 8).
 * Admin Web gửi toàn bộ dữ liệu ở bước "Xem lại và tạo"; server kiểm tra lại từ đầu.
 */
export interface CreateTripRequest {
  status: 'DRAFT' | 'READY';
  trip: {
    name: string;
    code: string;
    /** "dd/MM/yyyy" như nhập ở bước 1 */
    startDate: string;
    endDate: string;
    sheetUrl: string | null;
  };
  passengers: SheetPassenger[];
  buses: SheetBus[];
  rounds: SheetRound[];
  guides: SheetGuide[];
  assignments: SheetAssignment[];
}

/** Trạng thái hiển thị của Trip ở trang danh sách */
export type TripListStatus = 'DRAFT' | 'READY' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';

/** Một dòng của GET /api/trips */
export interface TripListItem {
  tripId: string;
  name: string;
  code: string | null;
  status: TripListStatus;
  /** yyyy-MM-dd */
  startDate: string | null;
  endDate: string | null;
  sheetUrl: string | null;
  passengers: number;
  joining: number;
  buses: number;
  rounds: number;
  roundsClosed: number;
  /** Round đang mở (nếu có) */
  openRound: number | null;
  updatedAt: string;
}

export interface TripListResponse {
  items: TripListItem[];
  counts: Record<'ALL' | TripListStatus, number>;
}
