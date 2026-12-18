/**
 * EXCUSED: không tham gia Round, có báo trước (docs/database.md mục 4.8).
 * Khác ABSENT (vắng không báo) – không tính vào "cần điểm danh".
 */
export type AttendanceStatus = 'UNMARKED' | 'PRESENT' | 'ABSENT' | 'EXCUSED';
export const ATTENDANCE_STATUSES: readonly AttendanceStatus[] = [
  'UNMARKED',
  'PRESENT',
  'ABSENT',
  'EXCUSED',
];
export type TripStatus = 'DRAFT' | 'READY' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
export type EventType = 'ATTENDANCE_MARKED' | 'ASSIGNMENT_CHANGED';
export type RoundStatus = 'DRAFT' | 'OPENED' | 'CLOSED';
export type EventResult = 'APPLIED' | 'CONFLICT' | 'REJECTED' | 'DUPLICATE';
export type UserRole = 'ADMIN' | 'GUIDE';
export type EventSource = 'MOBILE' | 'SHEETS' | 'SYSTEM';

/** Nhãn trạng thái Round hiển thị trên Admin Web và app Guide */
export const ROUND_STATUS_LABEL: Record<RoundStatus, string> = {
  DRAFT: 'Chưa mở',
  OPENED: 'Đang mở',
  CLOSED: 'Đã đóng',
};

/** Đếm hành khách theo trạng thái điểm danh – luôn đủ 4 khoá (kể cả 0) */
export function countByStatus(
  list: ReadonlyArray<{ status: AttendanceStatus }>,
): Record<AttendanceStatus, number> {
  const counts: Record<AttendanceStatus, number> = {
    UNMARKED: 0,
    PRESENT: 0,
    ABSENT: 0,
    EXCUSED: 0,
  };
  for (const p of list) counts[p.status] += 1;
  return counts;
}
