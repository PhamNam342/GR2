import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * rounds, round_bus_guides (docs/database.md mục 4.6, 4.9).
 */
export class CreateRounds1731100000400 implements MigrationInterface {
  name = 'CreateRounds1731100000400';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "rounds" (
        "round_id"     UUID           NOT NULL DEFAULT gen_random_uuid(),
        "trip_id"      UUID           NOT NULL,
        "round_no"     INT            NOT NULL,
        "title"        VARCHAR(100)   NOT NULL,
        "scheduled_at" TIMESTAMPTZ    NOT NULL,
        "note"         VARCHAR(255)   NULL,
        "status"       "round_status" NOT NULL DEFAULT 'DRAFT',
        "opened_at"    TIMESTAMPTZ    NULL,
        "closed_at"    TIMESTAMPTZ    NULL,
        CONSTRAINT "PK_rounds" PRIMARY KEY ("round_id"),
        CONSTRAINT "UQ_rounds_trip_round_no" UNIQUE ("trip_id", "round_no"),
        CONSTRAINT "UQ_rounds_id_trip" UNIQUE ("round_id", "trip_id"),
        CONSTRAINT "CHK_rounds_round_no" CHECK ("round_no" > 0),
        CONSTRAINT "CHK_rounds_closed_after_opened"
          CHECK ("closed_at" IS NULL OR "closed_at" >= "opened_at"),
        CONSTRAINT "FK_rounds_trip" FOREIGN KEY ("trip_id")
          REFERENCES "trips" ("trip_id") ON DELETE CASCADE
      );
    `);
    // Mỗi Trip chỉ một Round đang mở
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_rounds_one_opened_per_trip" ON "rounds" ("trip_id") WHERE "status" = 'OPENED';`,
    );

    await queryRunner.query(`
      CREATE TABLE "round_bus_guides" (
        "round_id"    UUID NOT NULL,
        "trip_bus_id" UUID NOT NULL,
        "guide_id"    UUID NOT NULL,
        CONSTRAINT "PK_round_bus_guides" PRIMARY KEY ("round_id", "trip_bus_id"),
        CONSTRAINT "UQ_round_bus_guides_round_guide" UNIQUE ("round_id", "guide_id"),
        CONSTRAINT "FK_round_bus_guides_round" FOREIGN KEY ("round_id")
          REFERENCES "rounds" ("round_id") ON DELETE CASCADE,
        CONSTRAINT "FK_round_bus_guides_trip_bus" FOREIGN KEY ("trip_bus_id")
          REFERENCES "trip_buses" ("trip_bus_id") ON DELETE CASCADE,
        CONSTRAINT "FK_round_bus_guides_guide" FOREIGN KEY ("guide_id")
          REFERENCES "users" ("user_id") ON DELETE RESTRICT
      );
    `);
    // Guide đăng nhập → các Round mình phụ trách
    await queryRunner.query(
      `CREATE INDEX "IDX_round_bus_guides_guide" ON "round_bus_guides" ("guide_id");`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "round_bus_guides";`);
    await queryRunner.query(`DROP TABLE IF EXISTS "rounds";`);
  }
}
