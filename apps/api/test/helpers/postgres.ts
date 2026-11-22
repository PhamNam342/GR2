import { DataSource } from 'typeorm';
import { ENTITIES } from '../../src/database/entities/index.js';
import { MIGRATIONS } from '../../src/database/migrations/index.js';

/**
 * PostgreSQL cho integration test. Mặc định postgres://tour:tour@localhost:5432/tour_test,
 * ghi đè bằng PG_TEST_URL. Từ chối chạy khi tên database không kết thúc bằng "_test"
 * vì helper XÓA TOÀN BỘ schema public trước khi chạy migration.
 */
export const PG_TEST_URL =
  process.env.PG_TEST_URL || 'postgres://tour:tour@localhost:5432/tour_test';

export function assertTestDatabase(url = PG_TEST_URL): void {
  const name = new URL(url).pathname.replace(/^\//, '');
  if (!name.endsWith('_test')) {
    throw new Error(
      `PG_TEST_URL phải trỏ tới database tên *_test (đang là "${name}") – test sẽ xóa sạch database này`,
    );
  }
}

/** Kết nối được PostgreSQL test không (để bỏ qua test khi máy chưa có) */
export async function canConnectPostgres(url = PG_TEST_URL): Promise<boolean> {
  const ds = new DataSource({ type: 'postgres', url, connectTimeoutMS: 2000 });
  try {
    await ds.initialize();
    await ds.destroy();
    return true;
  } catch {
    return false;
  }
}

/** Xóa schema, chạy toàn bộ migration từ đầu. Trả DataSource để test đọc / ghi trực tiếp. */
export async function resetTestDatabase(
  url = PG_TEST_URL,
): Promise<DataSource> {
  assertTestDatabase(url);
  const ds = new DataSource({
    type: 'postgres',
    url,
    entities: ENTITIES,
    migrations: MIGRATIONS,
    migrationsTableName: 'migrations',
  });
  await ds.initialize();
  await ds.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await ds.runMigrations();
  return ds;
}

/** Xóa dữ liệu giữa các test, giữ roles */
export async function truncateAll(ds: DataSource): Promise<void> {
  await ds.query(
    `TRUNCATE round_events, round_attendance, round_bus_guides, rounds,
              trip_passengers, trip_buses, trips, buses, users CASCADE`,
  );
}
