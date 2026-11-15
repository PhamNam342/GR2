import fs from 'node:fs';
import path from 'node:path';
import pg from '../node_modules/.pnpm/pg@8.23.1/node_modules/pg/lib/index.js';

// Đọc file .env thủ công để không phụ thuộc dotenv
const envPath = path.resolve(process.cwd(), '.env');
const envContent = fs.readFileSync(envPath, 'utf8');
const env = {};
for (const line of envContent.split('\n')) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('#')) continue;
  const eqIdx = trimmed.indexOf('=');
  if (eqIdx !== -1) {
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim();
    env[key] = val;
  }
}

const host = (env.Database_IP || env.DB_HOST || 'localhost').trim();
const port = parseInt((env.Database_Port || env.DB_PORT || '5432').trim(), 10);
const database = (env.Database_Database || env.DB_DATABASE || 'tour').trim();
const user = (env.Database_Username || env.DB_USERNAME || 'tour').trim();
const password = (env.Database_Password || env.DB_PASSWORD || 'tour').trim();

console.log(`🔍 Đang kiểm tra kết nối tới: ${host}:${port}/${database} (User: ${user})...`);

const client = new pg.Client({
  host,
  port,
  database,
  user,
  password,
  connectionTimeoutMillis: 5000,
});

async function main() {
  try {
    await client.connect();
    console.log('✅ KẾT NỐI POSTGRESQL THÀNH CÔNG!\n');

    // 1. Thông tin server
    const info = await client.query('SELECT current_database() as db, current_user as usr, version()');
    console.log(`📌 Database : ${info.rows[0].db}`);
    console.log(`📌 User     : ${info.rows[0].usr}`);
    console.log(`📌 Phiên bản: ${info.rows[0].version.split(',')[0]}\n`);

    // 2. Danh sách các bảng trong public schema
    const tablesRes = await client.query(`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public' 
      ORDER BY table_name;
    `);

    if (tablesRes.rows.length === 0) {
      console.log('⚠️ Database hiện tại CHƯA CÓ BẢNG NÀO trong schema "public".');
    } else {
      console.log(`📋 Tổng cộng có ${tablesRes.rows.length} bảng:`);
      for (const row of tablesRes.rows) {
        try {
          const countRes = await client.query(`SELECT COUNT(*) as count FROM "${row.table_name}"`);
          console.log(`  - 📁 Bảng "${row.table_name}": ${countRes.rows[0].count} dòng dữ liệu`);
        } catch {
          console.log(`  - 📁 Bảng "${row.table_name}"`);
        }
      }
    }

  } catch (err) {
    console.error('❌ LỖI KẾT NỐI:', err.message);
  } finally {
    try {
      await client.end();
    } catch {}
  }
}

main();
