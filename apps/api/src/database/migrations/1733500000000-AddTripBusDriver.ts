import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * trip_buses: tài xế của xe trong Trip (họ tên, SĐT) – tùy chọn.
 * Đặt ở trip_buses (không ở buses) vì cùng một xe mỗi chuyến có thể đổi tài xế.
 */
export class AddTripBusDriver1733500000000 implements MigrationInterface {
  name = 'AddTripBusDriver1733500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "trip_buses"
        ADD COLUMN IF NOT EXISTS "driver_name"  VARCHAR(100) NULL,
        ADD COLUMN IF NOT EXISTS "driver_phone" VARCHAR(20)  NULL;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "trip_buses"
        DROP COLUMN IF EXISTS "driver_phone",
        DROP COLUMN IF EXISTS "driver_name";
    `);
  }
}
