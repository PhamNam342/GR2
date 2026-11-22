import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * users: thêm phone, must_change_password, created_at (docs/database.md mục 4.2).
 * Tài khoản Guide tự tạo từ Sheet có must_change_password = TRUE.
 */
export class AlterUsersAddPhoneAndFlags1731100000000 implements MigrationInterface {
  name = 'AlterUsersAddPhoneAndFlags1731100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "users"
        ADD COLUMN IF NOT EXISTS "phone" VARCHAR(20) NULL,
        ADD COLUMN IF NOT EXISTS "must_change_password" BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS "created_at" TIMESTAMPTZ NOT NULL DEFAULT now();
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "users"
        DROP COLUMN IF EXISTS "created_at",
        DROP COLUMN IF EXISTS "must_change_password",
        DROP COLUMN IF EXISTS "phone";
    `);
  }
}
