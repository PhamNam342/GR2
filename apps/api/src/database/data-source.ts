import 'reflect-metadata';
import { DataSource } from 'typeorm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Role } from './entities/role.entity.js';
import { User } from './entities/user.entity.js';
import { CreateRolesAndUsers1730930000000 } from './migrations/1730930000000-CreateRolesAndUsers.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Tìm và đọc file .env
const envPaths = [
  path.resolve(process.cwd(), '.env'),
  path.resolve(__dirname, '../../../.env'),
  path.resolve(__dirname, '../../../../.env'),
];

let envContent = '';
for (const p of envPaths) {
  if (fs.existsSync(p)) {
    envContent = fs.readFileSync(p, 'utf8');
    break;
  }
}

const env: Record<string, string> = {};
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
const username = (env.Database_Username || env.DB_USERNAME || 'tour').trim();
const password = (env.Database_Password || env.DB_PASSWORD || 'tour').trim();

export const AppDataSource = new DataSource({
  type: 'postgres',
  host,
  port,
  database,
  username,
  password,
  entities: [Role, User],
  migrations: [CreateRolesAndUsers1730930000000],
  migrationsTableName: 'migrations', // Bảng lưu lịch sử các phiên bản migration
  synchronize: false, // TẮT tự động sync để quản lý chặt chẽ qua migration
  logging: true,
});

export default AppDataSource;
