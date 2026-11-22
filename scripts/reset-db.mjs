import fs from 'node:fs';
import path from 'node:path';
import { randomBytes, scryptSync } from 'node:crypto';
import pg from '../node_modules/.pnpm/pg@8.23.1/node_modules/pg/lib/index.js';

function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

// Đọc file .env
const envPath = path.resolve(process.cwd(), '.env');
const envContent = fs.readFileSync(envPath, 'utf8');
const env = {};
for (const line of envContent.split('\n')) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('#')) continue;
  const eqIdx = trimmed.indexOf('=');
  if (eqIdx !== -1) {
    env[trimmed.slice(0, eqIdx).trim()] = trimmed.slice(eqIdx + 1).trim();
  }
}

const host = (env.Database_IP || env.DB_HOST || 'localhost').trim();
const port = parseInt((env.Database_Port || env.DB_PORT || '5432').trim(), 10);
const database = (env.Database_Database || env.DB_DATABASE || 'tour').trim();
const user = (env.Database_Username || env.DB_USERNAME || 'tour').trim();
const password = (env.Database_Password || env.DB_PASSWORD || 'tour').trim();

console.log(`🔌 Đang kết nối tới ${host}:${port}/${database}...`);

const client = new pg.Client({
  host,
  port,
  database,
  user,
  password,
  connectionTimeoutMillis: 10000,
});

async function resetDatabase() {
  try {
    await client.connect();
    console.log('✅ Đã kết nối thành công.\n');

    console.log('🗑️  Đang tiến hành dọn dẹp và xóa toàn bộ các bảng, views cũ...');

    // 1. Xóa tất cả các view trong public schema
    const views = await client.query(`
      SELECT table_name FROM information_schema.views WHERE table_schema = 'public';
    `);
    for (const v of views.rows) {
      await client.query(`DROP VIEW IF EXISTS public."${v.table_name}" CASCADE;`);
      console.log(`   - Đã xóa view: ${v.table_name}`);
    }

    // 2. Xóa tất cả các bảng trong public schema
    const tables = await client.query(`
      SELECT tablename FROM pg_tables WHERE schemaname = 'public';
    `);
    for (const t of tables.rows) {
      await client.query(`DROP TABLE IF EXISTS public."${t.tablename}" CASCADE;`);
      console.log(`   - Đã xóa bảng: ${t.tablename}`);
    }

    // 3. Xóa các kiểu ENUM (trip_status, attendance_status…) – DROP TABLE không xóa kiểu,
    //    để lại thì migration CreateEnums báo "type already exists"
    const types = await client.query(`
      SELECT t.typname FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
      WHERE n.nspname = 'public' AND t.typtype = 'e';
    `);
    for (const t of types.rows) {
      await client.query(`DROP TYPE IF EXISTS public."${t.typname}" CASCADE;`);
      console.log(`   - Đã xóa kiểu: ${t.typname}`);
    }

    console.log('\n✨ Đã dọn dẹp sạch toàn bộ database cũ!');

    // 4. Tạo lại toàn bộ bảng bằng CHÍNH các migration (không viết DDL tay ở đây để khỏi lệch)
    console.log('\n🏗️  Đang chạy migration (apps/api/dist – cần build trước)...');
    let AppDataSource;
    try {
      ({ AppDataSource } = await import('../apps/api/dist/database/data-source.js'));
    } catch {
      throw new Error('Chưa build API. Chạy: pnpm --filter @tour/api build');
    }
    AppDataSource.setOptions({ logging: false });
    await AppDataSource.initialize();
    const ran = await AppDataSource.runMigrations();
    await AppDataSource.destroy();
    for (const m of ran) console.log(`   ✅ ${m.name}`);

    // 5. Nạp dữ liệu mẫu ban đầu (roles đã được migration CreateRolesAndUsers tạo)
    console.log('\n🌱 Đang nạp dữ liệu khởi tạo (Seed data)...');

    // Lấy roleId của ADMIN
    const adminRoleRes = await client.query(`SELECT role_id FROM public.roles WHERE code = 'ADMIN'`);
    const adminRoleId = adminRoleRes.rows[0].role_id;

    // Lấy roleId của GUIDE
    const guideRoleRes = await client.query(`SELECT role_id FROM public.roles WHERE code = 'GUIDE'`);
    const guideRoleId = guideRoleRes.rows[0].role_id;

    // Băm mật khẩu mặc định: '123456'
    const defaultPasswordHash = hashPassword('123456');

    // Tạo tài khoản Admin mặc định
    const adminRes = await client.query(`
      INSERT INTO public.users (email, password_hash, full_name, role_id, is_active)
      VALUES ($1, $2, $3, $4, $5)
      RETURNING user_id, email, full_name;
    `, ['admin@tour.com', defaultPasswordHash, 'Quản trị viên Hệ thống', adminRoleId, true]);
    console.log(`   ✅ Đã tạo tài khoản Admin:`);
    console.log(`      - Email: ${adminRes.rows[0].email}`);
    console.log(`      - Mật khẩu: 123456`);
    console.log(`      - User ID: ${adminRes.rows[0].user_id}`);

    // Tạo tài khoản Guide mẫu
    const guideRes = await client.query(`
      INSERT INTO public.users (email, password_hash, full_name, role_id, is_active)
      VALUES ($1, $2, $3, $4, $5)
      RETURNING user_id, email, full_name;
    `, ['guide@tour.com', defaultPasswordHash, 'Nguyễn Văn Hướng Dẫn', guideRoleId, true]);
    console.log(`   ✅ Đã tạo tài khoản Guide mẫu:`);
    console.log(`      - Email: ${guideRes.rows[0].email}`);
    console.log(`      - Mật khẩu: 123456`);
    console.log(`      - User ID: ${guideRes.rows[0].user_id}`);

    // 6. Tổng kết kiểm tra lại
    console.log('\n🎉 HOÀN TẤT KHỞI TẠO DATABASE MỚI!');
    const verifyTables = await client.query(`
      SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name;
    `);
    console.log(`📋 Các bảng hiện có: ${verifyTables.rows.map(r => r.table_name).join(', ')}`);

  } catch (err) {
    console.error('❌ LỖI TRONG QUÁ TRÌNH RESET:', err);
  } finally {
    await client.end();
  }
}

resetDatabase();
