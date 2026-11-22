import type { RoundStatus } from '@tour/shared';
import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

export const ROUND_STATUSES: RoundStatus[] = ['DRAFT', 'OPENED', 'CLOSED'];

/** docs/database.md mục 4.6 */
@Entity('rounds')
export class Round {
  @PrimaryGeneratedColumn('uuid', { name: 'round_id' })
  roundId!: string;

  @Column({ type: 'uuid', name: 'trip_id' })
  tripId!: string;

  @Column({ type: 'int', name: 'round_no' })
  roundNo!: number;

  @Column({ type: 'varchar', length: 100 })
  title!: string;

  @Column({ type: 'timestamptz', name: 'scheduled_at' })
  scheduledAt!: Date;

  @Column({ type: 'varchar', length: 255, nullable: true })
  note!: string | null;

  @Column({
    type: 'enum',
    enum: ROUND_STATUSES,
    enumName: 'round_status',
    default: 'DRAFT',
  })
  status!: RoundStatus;

  @Column({ type: 'timestamptz', nullable: true, name: 'opened_at' })
  openedAt!: Date | null;

  @Column({ type: 'timestamptz', nullable: true, name: 'closed_at' })
  closedAt!: Date | null;
}
