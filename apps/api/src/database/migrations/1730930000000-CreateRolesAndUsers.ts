import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateRolesAndUsers1730930000000 implements MigrationInterface {
  name = 'CreateRolesAndUsers1730930000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Kích hoạt extension UUID và Crypto
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS "uuid-ossp";`);
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS "pgcrypto";`);

    // 2. Tạo bảng roles
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "roles" (
        "role_id" SMALLINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        "code" VARCHAR(20) NOT NULL UNIQUE
      );
    `);

    // 3. Tạo bảng users
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "users" (
        "user_id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "email" VARCHAR(255) NOT NULL UNIQUE,
        "password_hash" VARCHAR(255) NOT NULL,
        "full_name" VARCHAR(100) NOT NULL,
        "role_id" SMALLINT NOT NULL,
        "is_active" BOOLEAN NOT NULL DEFAULT TRUE,
        CONSTRAINT "FK_users_role_id" FOREIGN KEY ("role_id") 
          REFERENCES "roles"("role_id") ON DELETE RESTRICT
      );
    `);

    // 4. Seed 2 role cơ bản nếu chưa có
    await queryRunner.query(`
      INSERT INTO "roles" ("code") 
      VALUES ('ADMIN'), ('GUIDE') 
      ON CONFLICT ("code") DO NOTHING;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Hoàn tác: xóa users trước rồi xóa roles
    await queryRunner.query(`DROP TABLE IF EXISTS "users";`);
    await queryRunner.query(`DROP TABLE IF EXISTS "roles";`);
  }
}
