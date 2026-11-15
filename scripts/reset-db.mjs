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

    console.log('\n✨ Đã dọn dẹp sạch toàn bộ database cũ!');

    // 3. Đảm bảo extension UUID được kích hoạt
    await client.query(`CREATE EXTENSION IF NOT EXISTS "uuid-ossp";`);
    await client.query(`CREATE EXTENSION IF NOT EXISTS "pgcrypto";`);
    console.log('🛠️  Đã kích hoạt extension "uuid-ossp" & "pgcrypto".');

    // 4. Tạo bảng `roles` mới theo đúng sơ đồ ERD
    console.log('\n🏗️  Đang tạo bảng "roles" mới...');
    await client.query(`
      CREATE TABLE public.roles (
        role_id SMALLINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        code VARCHAR(20) NOT NULL UNIQUE
      );
    `);
    console.log('   ✅ Đã tạo bảng "roles" (role_id: smallint PK, code: varchar(20) UK).');

    // 5. Tạo bảng `users` mới theo đúng sơ đồ ERD
    console.log('🏗️  Đang tạo bảng "users" mới...');
    await client.query(`
      CREATE TABLE public.users (
        user_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        email VARCHAR(255) NOT NULL UNIQUE,
        password_hash VARCHAR(255) NOT NULL,
        full_name VARCHAR(100) NOT NULL,
        role_id SMALLINT NOT NULL REFERENCES public.roles(role_id) ON DELETE RESTRICT,
        is_active BOOLEAN NOT NULL DEFAULT TRUE
      );
    `);
    console.log('   ✅ Đã tạo bảng "users" (user_id: uuid PK, email: varchar(255) UK, password_hash, full_name, role_id FK, is_active).');

    // 6. Nạp dữ liệu mẫu ban đầu (Seed data)
    console.log('\n🌱 Đang nạp dữ liệu khởi tạo (Seed data)...');

    // Seed roles
    await client.query(`
      INSERT INTO public.roles (code) VALUES ('ADMIN'), ('GUIDE');
    `);
    console.log('   ✅ Đã tạo 2 vai trò: ADMIN (role_id: 1), GUIDE (role_id: 2).');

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

    // 7. Tổng kết kiểm tra lại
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
