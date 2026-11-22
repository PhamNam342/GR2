import { AttendanceStatus, EventResult, EventSource, EventType } from './enums';

export interface AttendanceCommand {
  eventId: string; // UUID v4 do Client sinh (dùng làm Idempotency key chống trùng lặp)
  roundId: string; // UUID của Round đang mở
  tripPassengerId: string; // UUID của hành khách trong chuyến
  type: EventType;
  baseVersion: number; // Version dữ liệu mà Client đang nhìn thấy (dùng để phát hiện CONFLICT)
  newAttendanceStatus?: AttendanceStatus;
  excuseReason?: string; // Lý do khi newAttendanceStatus = EXCUSED
  newAssignedTripBusId?: string;
  newActualTripBusId?: string | null;
  isOffline: boolean; // Đánh dấu lệnh phát sinh trong lúc mất mạng
  clientTs: string; // Thời gian ISO 8601 trên thiết bị
}

export interface AppliedEvent extends AttendanceCommand {
  result: EventResult; // Kết quả: APPLIED, CONFLICT, REJECTED
  appliedVersion: number | null; // Version mới nhất được Redis gán (null nếu không áp dụng)
  roundSeq: number; // Thứ tự tuần tự do Redis INCR cấp cho Round
  source: EventSource; // Nguồn gốc: MOBILE, SHEETS, SYSTEM
  createdBy: string; // ID của Hướng dẫn viên thao tác
  serverTs: string; // Thời gian ghi nhận tại server
}
