import {
  ATTENDANCE_STATUSES,
  type AttendanceStatus,
  type EventResult,
  type EventSource,
  type EventType,
} from '@tour/shared';
import { Column, Entity, PrimaryColumn } from 'typeorm';

const EVENT_TYPES: EventType[] = ['ATTENDANCE_MARKED', 'ASSIGNMENT_CHANGED'];
const EVENT_SOURCES: EventSource[] = ['MOBILE', 'SHEETS', 'SYSTEM'];
const EVENT_RESULTS: EventResult[] = [
  'APPLIED',
  'CONFLICT',
  'REJECTED',
  'DUPLICATE',
];

/** Nhật ký thao tác điểm danh – ghi lô khi đóng Round (docs/database.md mục 4.10) */
@Entity('round_events')
export class RoundEvent {
  /** Do client sinh (AttendanceCommand.eventId) – chống trùng */
  @PrimaryColumn({ type: 'uuid', name: 'event_id' })
  eventId!: string;

  @Column({ type: 'uuid', name: 'round_id' })
  roundId!: string;

  @Column({ type: 'uuid', name: 'trip_passenger_id' })
  tripPassengerId!: string;

  @Column({ type: 'int', name: 'round_seq' })
  roundSeq!: number;

  @Column({
    type: 'enum',
    enum: EVENT_TYPES,
    enumName: 'event_type',
    name: 'event_type',
  })
  eventType!: EventType;

  @Column({ type: 'enum', enum: EVENT_SOURCES, enumName: 'event_source' })
  source!: EventSource;

  @Column({ type: 'int', name: 'base_version' })
  baseVersion!: number;

  @Column({ type: 'int', nullable: true, name: 'applied_version' })
  appliedVersion!: number | null;

  @Column({ type: 'enum', enum: EVENT_RESULTS, enumName: 'event_result' })
  result!: EventResult;

  @Column({
    type: 'enum',
    enum: ATTENDANCE_STATUSES as AttendanceStatus[],
    enumName: 'attendance_status',
    nullable: true,
    name: 'new_attendance_status',
  })
  newAttendanceStatus!: AttendanceStatus | null;

  @Column({
    type: 'varchar',
    length: 255,
    nullable: true,
    name: 'excuse_reason',
  })
  excuseReason!: string | null;

  @Column({ type: 'uuid', nullable: true, name: 'new_assigned_trip_bus_id' })
  newAssignedTripBusId!: string | null;

  @Column({ type: 'uuid', nullable: true, name: 'new_actual_trip_bus_id' })
  newActualTripBusId!: string | null;

  @Column({ type: 'boolean', default: false, name: 'is_offline' })
  isOffline!: boolean;

  /** NULL khi source khác MOBILE */
  @Column({ type: 'uuid', nullable: true, name: 'created_by' })
  createdBy!: string | null;

  @Column({ type: 'timestamptz', name: 'client_ts' })
  clientTs!: Date;

  @Column({ type: 'timestamptz', name: 'server_ts' })
  serverTs!: Date;
}
