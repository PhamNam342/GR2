import { AttendanceStatus, EventResult, EventSource, EventType, RoundStatus } from './enums';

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
  createdBy: string | null; // ID người thao tác (null khi SYSTEM / SHEETS)
  serverTs: string; // Thời gian ghi nhận tại server
}

/** Trạng thái hiện tại của một khách trong Round đang mở (Redis Hash round:{id}:state) */
export interface PassengerRoundState {
  tripPassengerId: string;
  /** NULL chỉ khi EXCUSED (docs/database.md mục 4.8) */
  assignedTripBusId: string | null;
  actualTripBusId: string | null;
  status: AttendanceStatus;
  excuseReason: string | null;
  version: number;
  updatedBy: string | null;
  updatedAt: string | null;
}

/**
 * Tin trên topic `events`: kết quả xử lý một lệnh.
 * APPLIED → `state` là trạng thái mới; CONFLICT → `state` là trạng thái hiện tại để client cập nhật lại.
 */
export interface AttendanceEventMessage extends AppliedEvent {
  state: PassengerRoundState | null;
  /** Lý do khi REJECTED (gửi riêng qua topic notify) */
  reason?: string;
}

/** Tin (retained) trên topic `status` */
export interface RoundStatusMessage {
  type: 'ROUND_OPENED' | 'ROUND_CLOSED';
  tripId: string;
  roundId: string;
  status: RoundStatus;
  at: string;
}

/**
 * MQTT 5 user property mang access token của người gửi lệnh:
 * `{ authorization: 'Bearer <accessToken>' }` – API kiểm tra như REST.
 */
export const MQTT_AUTH_PROPERTY = 'authorization';

/** GET /api/rounds/:id/snapshot */
export interface RoundSnapshotResponse {
  roundId: string;
  tripId: string;
  roundNo: number;
  title: string;
  scheduledAt: string;
  status: RoundStatus;
  openedAt: string | null;
  closedAt: string | null;
  /** Số thứ tự Event mới nhất – client so với roundSeq của Event nhận qua MQTT */
  lastSeq: number;
  passengers: Array<
    PassengerRoundState & {
      passengerCode: string;
      fullName: string;
      phone: string | null;
      note: string | null;
    }
  >;
  counts: Record<AttendanceStatus, number>;
}

/** POST /api/rounds/:id/open | close */
export interface RoundTransitionResponse {
  roundId: string;
  tripId: string;
  status: RoundStatus;
  openedAt: string | null;
  closedAt: string | null;
  /** Round khác được đóng tự động trước khi mở (closePrevious) */
  closedRoundId?: string;
  /** Khi đóng: số khách chưa điểm danh bị chuyển thành ABSENT */
  autoAbsent?: number;
  /** Khi đóng: số Event ghi xuống PostgreSQL */
  eventsSaved?: number;
}

/** GET /api/trips/:id – Admin, Guide của Trip */
export interface TripDetailResponse {
  tripId: string;
  name: string;
  code: string | null;
  status: 'DRAFT' | 'READY' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
  startDate: string | null; // YYYY-MM-DD
  endDate: string | null;
  sheetUrl: string | null;
  passengers: number;
  joining: number;
  buses: Array<{
    tripBusId: string;
    code: string;
    plate: string;
    capacity: number;
    note: string | null;
  }>;
  rounds: Array<{
    roundId: string;
    roundNo: number;
    title: string;
    scheduledAt: string;
    status: RoundStatus;
    openedAt: string | null;
    closedAt: string | null;
    /** Guide theo xe trong Round này (ô chưa giao thì không có) */
    guides: Array<{
      tripBusId: string;
      guideId: string;
      fullName: string;
      email: string;
      phone: string | null;
    }>;
  }>;
}

/** GET /api/me/trips – Trip mà Guide đang đăng nhập được phân công */
export interface MyTripItem {
  tripId: string;
  name: string;
  code: string | null;
  status: TripDetailResponse['status'];
  startDate: string | null;
  endDate: string | null;
  /** Round đang mở (nếu có) */
  openRound: { roundId: string; title: string; roundNo: number } | null;
  /** Round sắp tới gần nhất chưa mở */
  nextRound: { roundId: string; title: string; roundNo: number; scheduledAt: string } | null;
}
