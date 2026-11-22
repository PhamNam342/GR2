import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

/** Danh mục xe – dùng lại giữa các Trip (docs/database.md mục 4.3) */
@Entity('buses')
export class Bus {
  @PrimaryGeneratedColumn('uuid', { name: 'bus_id' })
  busId!: string;

  /** Đã chuẩn hóa: viết hoa, bỏ khoảng trắng / dấu chấm / gạch ngang */
  @Column({ type: 'varchar', length: 20, unique: true, name: 'plate_number' })
  plateNumber!: string;

  @Column({ type: 'int', name: 'capacity' })
  capacity!: number;

  @Column({ type: 'varchar', length: 500, nullable: true, name: 'image_url' })
  imageUrl!: string | null;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt!: Date;
}
