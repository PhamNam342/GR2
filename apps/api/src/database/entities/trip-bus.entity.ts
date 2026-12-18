import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

/** Xe trong một Trip (docs/database.md mục 4.5) */
@Entity('trip_buses')
export class TripBus {
  @PrimaryGeneratedColumn('uuid', { name: 'trip_bus_id' })
  tripBusId!: string;

  @Column({ type: 'uuid', name: 'trip_id' })
  tripId!: string;

  @Column({ type: 'uuid', name: 'bus_id' })
  busId!: string;

  /** Mã xe trong Trip, ví dụ BUS01 */
  @Column({ type: 'varchar', length: 10, name: 'bus_code' })
  busCode!: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  note!: string | null;

  /** Tài xế trong chuyến này (tùy chọn) */
  @Column({ type: 'varchar', length: 100, nullable: true, name: 'driver_name' })
  driverName!: string | null;

  @Column({ type: 'varchar', length: 20, nullable: true, name: 'driver_phone' })
  driverPhone!: string | null;
}
