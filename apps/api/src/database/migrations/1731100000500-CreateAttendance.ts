import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * round_attendance (mỗi khách × mỗi Round một dòng, có EXCUSED) và round_events
 * (docs/database.md mục 4.8, 4.10).
 */
export class CreateAttendance1731100000500 implements MigrationInterface {
  name = 'CreateAttendance1731100000500';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "round_attendance" (
        "round_id"             UUID                NOT NULL,
        "trip_passenger_id"    UUID                NOT NULL,
        "assigned_trip_bus_id" UUID                NULL,
        "actual_trip_bus_id"   UUID                NULL,
        "attendance_status"    "attendance_status" NOT NULL DEFAULT 'UNMARKED',
        "excuse_reason"        VARCHAR(255)        NULL,
        "final_version"        INT                 NOT NULL DEFAULT 0,
        "updated_by"           UUID                NULL,
        "updated_at"           TIMESTAMPTZ         NULL,
        CONSTRAINT "PK_round_attendance" PRIMARY KEY ("round_id", "trip_passenger_id"),
        -- Chưa điểm danh / có mặt / vắng thì phải biết khách thuộc xe nào; chỉ EXCUSED được để trống
        CONSTRAINT "CHK_round_attendance_bus_required"
          CHECK ("attendance_status" = 'EXCUSED' OR "assigned_trip_bus_id" IS NOT NULL),
        CONSTRAINT "FK_round_attendance_round" FOREIGN KEY ("round_id")
          REFERENCES "rounds" ("round_id") ON DELETE CASCADE,
        CONSTRAINT "FK_round_attendance_passenger" FOREIGN KEY ("trip_passenger_id")
          REFERENCES "trip_passengers" ("trip_passenger_id") ON DELETE CASCADE,
        CONSTRAINT "FK_round_attendance_assigned_bus" FOREIGN KEY ("assigned_trip_bus_id")
          REFERENCES "trip_buses" ("trip_bus_id"),
        CONSTRAINT "FK_round_attendance_actual_bus" FOREIGN KEY ("actual_trip_bus_id")
          REFERENCES "trip_buses" ("trip_bus_id"),
        CONSTRAINT "FK_round_attendance_updated_by" FOREIGN KEY ("updated_by")
          REFERENCES "users" ("user_id") ON DELETE SET NULL
      );
    `);
    for (const sql of [
      `CREATE INDEX "IDX_round_attendance_round_status" ON "round_attendance" ("round_id", "attendance_status");`,
      `CREATE INDEX "IDX_round_attendance_assigned_bus" ON "round_attendance" ("assigned_trip_bus_id");`,
      `CREATE INDEX "IDX_round_attendance_actual_bus" ON "round_attendance" ("actual_trip_bus_id");`,
      `CREATE INDEX "IDX_round_attendance_passenger" ON "round_attendance" ("trip_passenger_id");`,
    ]) {
      await queryRunner.query(sql);
    }

    await queryRunner.query(`
      CREATE TABLE "round_events" (
        "event_id"                 UUID                NOT NULL,
        "round_id"                 UUID                NOT NULL,
        "trip_passenger_id"        UUID                NOT NULL,
        "round_seq"                INT                 NOT NULL,
        "event_type"               "event_type"        NOT NULL,
        "source"                   "event_source"      NOT NULL,
        "base_version"             INT                 NOT NULL,
        "applied_version"          INT                 NULL,
        "result"                   "event_result"      NOT NULL,
        "new_attendance_status"    "attendance_status" NULL,
        "excuse_reason"            VARCHAR(255)        NULL,
        "new_assigned_trip_bus_id" UUID                NULL,
        "new_actual_trip_bus_id"   UUID                NULL,
        "is_offline"               BOOLEAN             NOT NULL DEFAULT FALSE,
        "created_by"               UUID                NULL,
        "client_ts"                TIMESTAMPTZ         NOT NULL,
        "server_ts"                TIMESTAMPTZ         NOT NULL,
        CONSTRAINT "PK_round_events" PRIMARY KEY ("event_id"),
        CONSTRAINT "UQ_round_events_round_seq" UNIQUE ("round_id", "round_seq"),
        CONSTRAINT "CHK_round_events_status_matches_type"
          CHECK (("event_type" = 'ATTENDANCE_MARKED') = ("new_attendance_status" IS NOT NULL)),
        CONSTRAINT "FK_round_events_round" FOREIGN KEY ("round_id")
          REFERENCES "rounds" ("round_id") ON DELETE CASCADE,
        CONSTRAINT "FK_round_events_passenger" FOREIGN KEY ("trip_passenger_id")
          REFERENCES "trip_passengers" ("trip_passenger_id") ON DELETE CASCADE,
        CONSTRAINT "FK_round_events_new_assigned_bus" FOREIGN KEY ("new_assigned_trip_bus_id")
          REFERENCES "trip_buses" ("trip_bus_id"),
        CONSTRAINT "FK_round_events_new_actual_bus" FOREIGN KEY ("new_actual_trip_bus_id")
          REFERENCES "trip_buses" ("trip_bus_id"),
        CONSTRAINT "FK_round_events_created_by" FOREIGN KEY ("created_by")
          REFERENCES "users" ("user_id") ON DELETE SET NULL
      );
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_round_events_passenger_history" ON "round_events" ("round_id", "trip_passenger_id", "round_seq");`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_round_events_created_by" ON "round_events" ("created_by");`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "round_events";`);
    await queryRunner.query(`DROP TABLE IF EXISTS "round_attendance";`);
  }
}
