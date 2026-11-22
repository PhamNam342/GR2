import type { CreateTripRequest, TripStatus } from '@tour/shared';
import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export const TRIP_STATUSES: TripStatus[] = [
  'DRAFT',
  'READY',
  'IN_PROGRESS',
  'COMPLETED',
  'CANCELLED',
];

/** docs/database.md mục 4.4 */
@Entity('trips')
export class Trip {
  @PrimaryGeneratedColumn('uuid', { name: 'trip_id' })
  tripId!: string;

  /** NULL chỉ khi DRAFT (CHK_trips_code_required) */
  @Column({ type: 'varchar', length: 30, nullable: true, unique: true })
  code!: string | null;

  @Column({ type: 'varchar', length: 150 })
  name!: string;

  /** DATE trả về dạng "yyyy-MM-dd" */
  @Column({ type: 'date', nullable: true, name: 'start_date' })
  startDate!: string | null;

  @Column({ type: 'date', nullable: true, name: 'end_date' })
  endDate!: string | null;

  @Column({
    type: 'enum',
    enum: TRIP_STATUSES,
    enumName: 'trip_status',
    default: 'DRAFT',
  })
  status!: TripStatus;

  @Column({
    type: 'varchar',
    length: 100,
    nullable: true,
    unique: true,
    name: 'sheet_spreadsheet_id',
  })
  sheetSpreadsheetId!: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true, name: 'sheet_url' })
  sheetUrl!: string | null;

  /** Toàn bộ dữ liệu wizard khi DRAFT; NULL khi đã tạo */
  @Column({ type: 'jsonb', nullable: true, name: 'draft_data' })
  draftData!: CreateTripRequest | null;

  @Column({ type: 'uuid', name: 'created_by' })
  createdBy!: string;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz', name: 'updated_at' })
  updatedAt!: Date;
}
