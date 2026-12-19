import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * users.last_login_at: lần đăng nhập gần nhất – cột "Đăng nhập gần nhất" ở trang Tài khoản.
 * NULL = chưa đăng nhập lần nào (vừa nhận mật khẩu qua email).
 */
export class AddUserLastLoginAt1734500000000 implements MigrationInterface {
  name = 'AddUserLastLoginAt1734500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "users"
        ADD COLUMN IF NOT EXISTS "last_login_at" TIMESTAMPTZ NULL;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "users" DROP COLUMN IF EXISTS "last_login_at";
    `);
  }
}
