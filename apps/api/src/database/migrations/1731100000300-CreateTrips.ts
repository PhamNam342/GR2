import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * trips, trip_buses, trip_passengers (docs/database.md mục 4.4, 4.5, 4.7).
 * Không có bảng passengers: mỗi Trip tạo khách mới (đã chốt, mục 9).
 */
export class CreateTrips1731100000300 implements MigrationInterface {
  name = 'CreateTrips1731100000300';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "trips" (
        "trip_id"              UUID          NOT NULL DEFAULT gen_random_uuid(),
        "code"                 VARCHAR(30)   NULL,
        "name"                 VARCHAR(150)  NOT NULL,
        "start_date"           DATE          NULL,
        "end_date"             DATE          NULL,
        "status"               "trip_status" NOT NULL DEFAULT 'DRAFT',
        "sheet_spreadsheet_id" VARCHAR(100)  NULL,
        "sheet_url"            VARCHAR(500)  NULL,
        "draft_data"           JSONB         NULL,
        "created_by"           UUID          NOT NULL,
        "created_at"           TIMESTAMPTZ   NOT NULL DEFAULT now(),
        "updated_at"           TIMESTAMPTZ   NOT NULL DEFAULT now(),
        CONSTRAINT "PK_trips" PRIMARY KEY ("trip_id"),
        CONSTRAINT "UQ_trips_code" UNIQUE ("code"),
        CONSTRAINT "UQ_trips_sheet_spreadsheet_id" UNIQUE ("sheet_spreadsheet_id"),
        CONSTRAINT "CHK_trips_code_required" CHECK ("status" = 'DRAFT' OR "code" IS NOT NULL),
        CONSTRAINT "CHK_trips_dates_required"
          CHECK ("status" = 'DRAFT' OR ("start_date" IS NOT NULL AND "end_date" IS NOT NULL)),
        CONSTRAINT "CHK_trips_date_range" CHECK ("end_date" >= "start_date"),
        CONSTRAINT "FK_trips_created_by" FOREIGN KEY ("created_by")
          REFERENCES "users" ("user_id") ON DELETE RESTRICT
      );
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_trips_status_start_date" ON "trips" ("status", "start_date" DESC);`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_trips_created_by" ON "trips" ("created_by");`,
    );

    await queryRunner.query(`
      CREATE TABLE "trip_buses" (
        "trip_bus_id" UUID         NOT NULL DEFAULT gen_random_uuid(),
        "trip_id"     UUID         NOT NULL,
        "bus_id"      UUID         NOT NULL,
        "bus_code"    VARCHAR(10)  NOT NULL,
        "note"        VARCHAR(255) NULL,
        CONSTRAINT "PK_trip_buses" PRIMARY KEY ("trip_bus_id"),
        CONSTRAINT "UQ_trip_buses_trip_bus_code" UNIQUE ("trip_id", "bus_code"),
        CONSTRAINT "UQ_trip_buses_trip_bus" UNIQUE ("trip_id", "bus_id"),
        CONSTRAINT "UQ_trip_buses_id_trip" UNIQUE ("trip_bus_id", "trip_id"),
        CONSTRAINT "FK_trip_buses_trip" FOREIGN KEY ("trip_id")
          REFERENCES "trips" ("trip_id") ON DELETE CASCADE,
        CONSTRAINT "FK_trip_buses_bus" FOREIGN KEY ("bus_id")
          REFERENCES "buses" ("bus_id") ON DELETE RESTRICT
      );
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_trip_buses_bus" ON "trip_buses" ("bus_id");`,
    );

    await queryRunner.query(`
      CREATE TABLE "trip_passengers" (
        "trip_passenger_id"   UUID         NOT NULL DEFAULT gen_random_uuid(),
        "trip_id"             UUID         NOT NULL,
        "passenger_code"      VARCHAR(20)  NOT NULL,
        "full_name"           VARCHAR(100) NOT NULL,
        "phone"               VARCHAR(20)  NULL,
        "planned_trip_bus_id" UUID         NULL,
        "is_joining"          BOOLEAN      NOT NULL DEFAULT TRUE,
        "note"                VARCHAR(255) NULL,
        "sheet_row"           INT          NULL,
        "created_at"          TIMESTAMPTZ  NOT NULL DEFAULT now(),
        CONSTRAINT "PK_trip_passengers" PRIMARY KEY ("trip_passenger_id"),
        CONSTRAINT "UQ_trip_passengers_trip_code" UNIQUE ("trip_id", "passenger_code"),
        CONSTRAINT "UQ_trip_passengers_id_trip" UNIQUE ("trip_passenger_id", "trip_id"),
        CONSTRAINT "FK_trip_passengers_trip" FOREIGN KEY ("trip_id")
          REFERENCES "trips" ("trip_id") ON DELETE CASCADE,
        CONSTRAINT "FK_trip_passengers_planned_bus" FOREIGN KEY ("planned_trip_bus_id")
          REFERENCES "trip_buses" ("trip_bus_id") ON DELETE SET NULL
      );
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_trip_passengers_planned_bus" ON "trip_passengers" ("planned_trip_bus_id");`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "trip_passengers";`);
    await queryRunner.query(`DROP TABLE IF EXISTS "trip_buses";`);
    await queryRunner.query(`DROP TABLE IF EXISTS "trips";`);
  }
}
