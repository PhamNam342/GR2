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
