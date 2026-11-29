import type {
  AttendanceCommand,
  AttendanceEventMessage,
  PassengerRoundState,
  RoundSnapshotResponse,
} from '@tour/shared';

/**
 * Logic thuần (không phụ thuộc React Native) của màn điểm danh:
 * trạng thái server + hàng đợi lệnh chưa được xác nhận (outbox) → trạng thái hiển thị.
 */

export type Passenger = RoundSnapshotResponse['passengers'][number];

export interface RoundData {
  snapshot: RoundSnapshotResponse | null;
  /** Lệnh đã tạo trên máy, chờ server trả APPLIED / CONFLICT / REJECTED – theo thứ tự tạo */
  pending: AttendanceCommand[];
}

export type ViewPassenger = Passenger & { pending: boolean };

/** Áp một lệnh lên trạng thái (lạc quan) – giống cách server áp patch */
export function applyCommand(
  state: PassengerRoundState,
  cmd: AttendanceCommand,
  userId: string | null,
): PassengerRoundState {
  const next: PassengerRoundState = {
    ...state,
    version: state.version + 1,
    updatedBy: userId,
    updatedAt: cmd.clientTs,
  };
  if (cmd.type === 'ATTENDANCE_MARKED' && cmd.newAttendanceStatus) {
    next.status = cmd.newAttendanceStatus;
    next.excuseReason = cmd.newAttendanceStatus === 'EXCUSED' ? (cmd.excuseReason ?? null) : null;
  }
  if (cmd.type === 'ASSIGNMENT_CHANGED' && cmd.newAssignedTripBusId) {
    next.assignedTripBusId = cmd.newAssignedTripBusId;
  }
  if (cmd.newActualTripBusId !== undefined) next.actualTripBusId = cmd.newActualTripBusId;
  return next;
}

/** Danh sách hiển thị: trạng thái server + các lệnh đang chờ của từng khách */
export function viewOf(data: RoundData, userId: string | null): ViewPassenger[] {
  if (!data.snapshot) return [];
  const byPassenger = new Map<string, AttendanceCommand[]>();
  for (const cmd of data.pending) {
    const list = byPassenger.get(cmd.tripPassengerId) ?? [];
    list.push(cmd);
    byPassenger.set(cmd.tripPassengerId, list);
  }
  return data.snapshot.passengers.map(p => {
    const cmds = byPassenger.get(p.tripPassengerId);
    if (!cmds) return { ...p, pending: false };
    let state: PassengerRoundState = p;
    for (const c of cmds) state = applyCommand(state, c, userId);
    return { ...p, ...state, pending: true };
  });
}

/** Nhận Event từ server: bỏ lệnh khỏi outbox, cập nhật trạng thái nếu mới hơn */
export function applyEvent(
  data: RoundData,
  ev: AttendanceEventMessage,
): { data: RoundData; ownConflict: boolean } {
  const wasPending = data.pending.some(c => c.eventId === ev.eventId);
  const pending = wasPending ? data.pending.filter(c => c.eventId !== ev.eventId) : data.pending;
  if (!data.snapshot || !ev.state || ev.roundId !== data.snapshot.roundId) {
    return { data: { ...data, pending }, ownConflict: false };
  }
  const state = ev.state;
  const passengers = data.snapshot.passengers.map(p =>
    p.tripPassengerId === state.tripPassengerId && state.version >= p.version
      ? { ...p, ...state }
      : p,
  );
  return {
    data: {
      pending,
      snapshot: {
        ...data.snapshot,
        passengers,
        lastSeq: Math.max(data.snapshot.lastSeq, ev.roundSeq),
      },
    },
    ownConflict: wasPending && ev.result === 'CONFLICT',
  };
}

/** Event có số thứ tự nhảy cóc → đã bỏ lỡ Event, cần tải lại snapshot */
export function missedEvents(data: RoundData, ev: AttendanceEventMessage): boolean {
  return !!data.snapshot && ev.roundSeq > data.snapshot.lastSeq + 1;
}

export function countOf(list: Array<{ status: PassengerRoundState['status'] }>) {
  const c = { UNMARKED: 0, PRESENT: 0, ABSENT: 0, EXCUSED: 0 };
  for (const p of list) c[p.status] += 1;
  return c;
}

export const REJECT_REASON: Record<string, string> = {
  UNAUTHENTICATED: 'Phiên đăng nhập hết hạn, đăng nhập lại',
  FORBIDDEN: 'Bạn không được phân công trong Trip này',
  INVALID_COMMAND: 'Lệnh không hợp lệ',
  ROUND_MISMATCH: 'Lệnh không thuộc Round này',
  ROUND_NOT_OPEN: 'Round chưa mở hoặc đã đóng',
  NOT_IN_ROUND: 'Khách không có trong Round',
  UNKNOWN_BUS: 'Xe không thuộc Trip',
  ASSIGNED_BUS_REQUIRED: 'Khách chưa được xếp xe – không đánh Có mặt / Vắng được',
};
