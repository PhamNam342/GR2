import type { RoundStatus, TripStatus } from './enums';

/**
 * Quản lý tài khoản (Admin Web → Tài khoản) và tự đổi / quên mật khẩu.
 * API: apps/api/src/modules/users/README.md
 */

export type AccountRole = 'ADMIN' | 'GUIDE';

/** Lọc trạng thái ở GET /api/users?status= */
export type AccountStatusFilter = 'active' | 'locked' | 'never_logged_in';

/** Một ô phân công Guide: Trip × Round × Xe */
export interface AccountAssignment {
  tripId: string;
  tripName: string;
  tripCode: string | null;
  tripStatus: TripStatus;
  roundId: string;
  roundNo: number;
  roundTitle: string;
  roundStatus: RoundStatus;
  /** Tổng số Round của Trip (hiện "Round 3/5") */
  roundCount: number;
  scheduledAt: string;
  tripBusId: string;
  busCode: string;
}

export interface AccountListItem {
  userId: string;
  email: string;
  fullName: string;
  phone: string | null;
  role: AccountRole;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  /** Guide: Round đang mở, hoặc Round sắp tới gần nhất của Trip chưa kết thúc */
  currentAssignment: AccountAssignment | null;
  /** Là tài khoản của Admin đang xem */
  isSelf: boolean;
}

export interface AccountCounts {
  all: number;
  admin: number;
  guide: number;
  locked: number;
  neverLoggedIn: number;
  /** Guide đang phụ trách ít nhất một Trip đang chạy */
  guidesOnRunningTrips: number;
}

/** GET /api/users */
export interface AccountListResponse {
  items: AccountListItem[];
  total: number;
  page: number;
  pageSize: number;
  counts: AccountCounts;
}

export type SessionClient = 'guide-app' | 'admin-web' | 'unknown';

/** Một thiết bị đang đăng nhập */
export interface AccountSession {
  sid: string;
  client: SessionClient;
  /** ios | android | web | null */
  platform: string | null;
  createdAt: string | null;
  lastSeenAt: string | null;
}

/** GET /api/users/:id */
export interface AccountDetail extends AccountListItem {
  assignments: AccountAssignment[];
  sessions: AccountSession[];
}

/** POST /api/users */
export interface CreateAccountRequest {
  fullName: string;
  email: string;
  phone?: string | null;
  role: AccountRole;
}

/** PATCH /api/users/:id */
export interface UpdateAccountRequest {
  fullName?: string;
  email?: string;
  phone?: string | null;
  role?: AccountRole;
}

/** POST /api/users → 201 */
export interface CreateAccountResponse {
  user: AccountListItem;
  /** false: gửi email lỗi – Admin bấm "Gửi mật khẩu mới qua email" để thử lại */
  emailSent: boolean;
}

/** POST /api/users/:id/lock */
export interface LockAccountResponse {
  user: AccountListItem;
  /** Xe × Round chưa đóng mà người này đang phụ trách – cần phân công Guide khác */
  affectedAssignments: AccountAssignment[];
}

/** POST /api/users/:id/reset-password */
export interface ResetPasswordResponse {
  emailSent: boolean;
}

/** POST /api/auth/change-password */
export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
  /** Đăng xuất các thiết bị khác (thiết bị đang dùng vẫn đăng nhập) */
  logoutOthers?: boolean;
}

export type AccountErrorCode =
  | 'USER_EMAIL_EXISTS'
  | 'CANNOT_LOCK_SELF'
  | 'CANNOT_CHANGE_OWN_ROLE'
  | 'LAST_ADMIN'
  | 'ACCOUNT_LOCKED'
  | 'WRONG_PASSWORD'
  | 'WEAK_PASSWORD'
  | 'TOKEN_INVALID';

export const PASSWORD_MIN_LENGTH = 8;

/**
 * Quy tắc mật khẩu do người dùng tự đặt (dùng chung API, Admin Web, app).
 * Trả về danh sách lỗi tiếng Việt; rỗng = hợp lệ.
 */
export function passwordProblems(
  password: string,
  options: { current?: string; email?: string } = {},
): string[] {
  const problems: string[] = [];
  if (password.length < PASSWORD_MIN_LENGTH) {
    problems.push(`Ít nhất ${PASSWORD_MIN_LENGTH} ký tự`);
  }
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    problems.push('Có cả chữ và số');
  }
  if (options.current !== undefined && password === options.current) {
    problems.push('Khác mật khẩu hiện tại');
  }
  if (options.email && password.toLowerCase() === options.email.trim().toLowerCase()) {
    problems.push('Không trùng email');
  }
  return problems;
}
