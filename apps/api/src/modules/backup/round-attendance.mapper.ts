import type { AttendanceStatus, PassengerRoundState } from '@tour/shared';
import type { DataSource, EntityManager } from 'typeorm';

/** Một dòng round_attendance như PostgreSQL trả về */
export interface AttendanceRow {
  trip_passenger_id: string;
  assigned_trip_bus_id: string | null;
  actual_trip_bus_id: string | null;
  attendance_status: AttendanceStatus;
  excuse_reason: string | null;
  final_version: number;
  updated_by: string | null;
  updated_at: Date | null;
}

/** Đọc trạng thái điểm danh đã lưu của một Round */
export async function loadAttendance(
  manager: EntityManager | DataSource,
  roundId: string,
): Promise<AttendanceRow[]> {
  return (await manager.query(
    `SELECT trip_passenger_id, assigned_trip_bus_id, actual_trip_bus_id, attendance_status,
            excuse_reason, final_version, updated_by, updated_at
       FROM round_attendance WHERE round_id = $1`,
    [roundId],
  )) as AttendanceRow[];
}

/** Dòng PostgreSQL → trạng thái dùng trong Redis / API */
export function toState(r: AttendanceRow): PassengerRoundState {
  return {
    tripPassengerId: r.trip_passenger_id,
    assignedTripBusId: r.assigned_trip_bus_id,
    actualTripBusId: r.actual_trip_bus_id,
    status: r.attendance_status,
    excuseReason: r.excuse_reason,
    version: Number(r.final_version),
    updatedBy: r.updated_by,
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : null,
  };
}
