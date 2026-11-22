import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

/** Khách trong một Trip – đã gộp bảng passengers (docs/database.md mục 4.7) */
@Entity('trip_passengers')
export class TripPassenger {
  @PrimaryGeneratedColumn('uuid', { name: 'trip_passenger_id' })
  tripPassengerId!: string;

  @Column({ type: 'uuid', name: 'trip_id' })
  tripId!: string;

  @Column({ type: 'varchar', length: 20, name: 'passenger_code' })
  passengerCode!: string;

  @Column({ type: 'varchar', length: 100, name: 'full_name' })
  fullName!: string;

  @Column({ type: 'varchar', length: 20, nullable: true })
  phone!: string | null;

  @Column({ type: 'uuid', nullable: true, name: 'planned_trip_bus_id' })
  plannedTripBusId!: string | null;

  @Column({ type: 'boolean', default: true, name: 'is_joining' })
  isJoining!: boolean;

  @Column({ type: 'varchar', length: 255, nullable: true })
  note!: string | null;

  /** Dòng trên Sheet – để ghi kết quả ngược lại đúng dòng */
  @Column({ type: 'int', nullable: true, name: 'sheet_row' })
  sheetRow!: number | null;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt!: Date;
}
