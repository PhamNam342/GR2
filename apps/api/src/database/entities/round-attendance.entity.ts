import { ATTENDANCE_STATUSES, type AttendanceStatus } from '@tour/shared';
import { Column, Entity, PrimaryColumn } from 'typeorm';

/**
 * Kết quả điểm danh của mỗi khách trong mỗi Round (docs/database.md mục 4.8).
 * Tạo sẵn cho mọi khách × mọi Round khi tạo Trip; cập nhật khi đóng Round.
 */
@Entity('round_attendance')
export class RoundAttendance {
  @PrimaryColumn({ type: 'uuid', name: 'round_id' })
  roundId!: string;

  @PrimaryColumn({ type: 'uuid', name: 'trip_passenger_id' })
  tripPassengerId!: string;

  /** NULL chỉ khi EXCUSED */
  @Column({ type: 'uuid', nullable: true, name: 'assigned_trip_bus_id' })
  assignedTripBusId!: string | null;

  @Column({ type: 'uuid', nullable: true, name: 'actual_trip_bus_id' })
  actualTripBusId!: string | null;

  @Column({
    type: 'enum',
    enum: ATTENDANCE_STATUSES as AttendanceStatus[],
    enumName: 'attendance_status',
    default: 'UNMARKED',
    name: 'attendance_status',
  })
  attendanceStatus!: AttendanceStatus;

  @Column({
    type: 'varchar',
    length: 255,
    nullable: true,
    name: 'excuse_reason',
  })
  excuseReason!: string | null;

  @Column({ type: 'int', default: 0, name: 'final_version' })
  finalVersion!: number;

  @Column({ type: 'uuid', nullable: true, name: 'updated_by' })
  updatedBy!: string | null;

  @Column({ type: 'timestamptz', nullable: true, name: 'updated_at' })
  updatedAt!: Date | null;
}
