import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * buses – danh mục xe, dùng lại giữa các Trip (docs/database.md mục 4.3).
 * plate_number đã chuẩn hóa (viết hoa, bỏ khoảng trắng / dấu chấm / gạch ngang).
 */
export class CreateBuses1731100000200 implements MigrationInterface {
  name = 'CreateBuses1731100000200';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "buses" (
        "bus_id"       UUID         NOT NULL DEFAULT gen_random_uuid(),
        "plate_number" VARCHAR(20)  NOT NULL,
        "capacity"     INT          NOT NULL,
        "image_url"    VARCHAR(500) NULL,
        "created_at"   TIMESTAMPTZ  NOT NULL DEFAULT now(),
        CONSTRAINT "PK_buses" PRIMARY KEY ("bus_id"),
        CONSTRAINT "UQ_buses_plate_number" UNIQUE ("plate_number"),
        CONSTRAINT "CHK_buses_capacity" CHECK ("capacity" > 0)
      );
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "buses";`);
  }
}
