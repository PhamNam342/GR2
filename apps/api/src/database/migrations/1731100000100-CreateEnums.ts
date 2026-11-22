import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 6 kiểu ENUM (docs/database.md mục 4.0) – giá trị trùng packages/shared/src/enums.ts.
 * ENUM của PostgreSQL thêm giá trị được (ALTER TYPE ... ADD VALUE) nhưng không xóa/đổi tên được.
 */
export class CreateEnums1731100000100 implements MigrationInterface {
  name = 'CreateEnums1731100000100';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "trip_status" AS ENUM ('DRAFT', 'READY', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');`,
    );
    await queryRunner.query(
      `CREATE TYPE "round_status" AS ENUM ('DRAFT', 'OPENED', 'CLOSED');`,
    );
    await queryRunner.query(
      `CREATE TYPE "attendance_status" AS ENUM ('UNMARKED', 'PRESENT', 'ABSENT', 'EXCUSED');`,
    );
    await queryRunner.query(
      `CREATE TYPE "event_type" AS ENUM ('ATTENDANCE_MARKED', 'ASSIGNMENT_CHANGED');`,
    );
    await queryRunner.query(
      `CREATE TYPE "event_source" AS ENUM ('MOBILE', 'SHEETS', 'SYSTEM');`,
    );
    await queryRunner.query(
      `CREATE TYPE "event_result" AS ENUM ('APPLIED', 'CONFLICT', 'REJECTED', 'DUPLICATE');`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const name of [
      'event_result',
      'event_source',
      'event_type',
      'attendance_status',
      'round_status',
      'trip_status',
    ]) {
      await queryRunner.query(`DROP TYPE IF EXISTS "${name}";`);
    }
  }
}
