/**
 * Chạy thử đọc Google Sheet KHÔNG cần khởi động API / PostgreSQL / Redis.
 *
 *   pnpm --filter @tour/api sheet:preview "<link Sheet>" [--start 20/10/2026] [--end 22/10/2026] [--json]
 *
 * Đọc GOOGLE_SA_EMAIL, GOOGLE_SA_PRIVATE_KEY từ file .env ở gốc repo.
 * Không kiểm tra tài khoản Guide (cần database) – cột "Tài khoản" hiện UNKNOWN.
 */
import { ConfigService } from '@nestjs/config';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import googleConfig from '../config/google.config.js';
import { GoogleSheetsClient } from '../modules/sheets/google-sheets.client.js';
import { SheetReadException } from '../modules/sheets/sheet-read.exception.js';
import {
  buildSheetPreview,
  REQUIRED_TAB_NAMES,
} from '../modules/sheets/sheet-preview.js';
import { parseSpreadsheetId } from '../modules/sheets/sheet-text.util.js';

function loadEnv() {
  for (const file of ['.env', '../.env', '../../.env'].map((f) =>
    resolve(process.cwd(), f),
  )) {
    if (!existsSync(file)) continue;
    for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
      const m = /^\s*([\w.-]+)\s*=\s*(.*)$/.exec(line);
      if (!m || line.trim().startsWith('#') || process.env[m[1]] !== undefined)
        continue;
      process.env[m[1]] = m[2].trim().replace(/^(['"])(.*)\1$/, '$2');
    }
    return file;
  }
  return null;
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const url = process.argv
    .slice(2)
    .find((a) => !a.startsWith('--') && !/^\d/.test(a));
  if (!url) {
    console.error(
      'Cách dùng: pnpm --filter @tour/api sheet:preview "<link Google Sheet>" [--start dd/MM/yyyy] [--end dd/MM/yyyy] [--json]',
    );
    process.exit(1);
  }

  const envFile = loadEnv();
  const client = new GoogleSheetsClient(
    new ConfigService({ google: googleConfig() }),
  );
  console.log(`.env           : ${envFile ?? '(không tìm thấy)'}`);
  console.log(
    `Service account: ${client.serviceAccountEmail || '(chưa cấu hình)'}`,
  );

  const id = parseSpreadsheetId(url);
  if (!id) {
    console.error(
      'Link không phải Google Sheet (cần dạng https://docs.google.com/spreadsheets/d/...)',
    );
    process.exit(1);
  }

  const started = Date.now();
  const raw = await client.readSpreadsheet(id, REQUIRED_TAB_NAMES);
  const preview = await buildSheetPreview(raw, {
    tripStartDate: arg('--start'),
    tripEndDate: arg('--end'),
  });

  if (process.argv.includes('--json')) {
    console.log(JSON.stringify(preview, null, 2));
    return;
  }

  const s = preview.summary;
  console.log(
    `Sheet          : ${preview.sheet.title}  (${Date.now() - started} ms)`,
  );
  console.log(`Các tab        : ${raw.tabTitles.join(', ')}`);
  console.log('');
  console.log(
    `Hành khách ${s.passengers} (tham gia ${s.joining}) · Xe ${s.buses} · Round ${s.rounds} · ` +
      `Guide ${s.guides} · Phân công ${s.assignments}`,
  );
  console.log(`Lỗi ${s.errors} · Cảnh báo ${s.warnings}`);

  if (preview.issues.length > 0) {
    console.log('\nVấn đề:');
    for (const i of preview.issues.slice(0, 50)) {
      const where = [
        i.tab,
        i.row ? `dòng ${i.row}` : '',
        i.column ? `cột ${i.column}` : '',
      ]
        .filter(Boolean)
        .join(' · ');
      console.log(
        `  ${i.severity === 'ERROR' ? 'LỖI     ' : 'CẢNH BÁO'}  ${i.code.padEnd(26)} ${where}  –  ${i.message}`,
      );
    }
    if (preview.issues.length > 50)
      console.log(
        `  ... và ${preview.issues.length - 50} vấn đề khác (xem --json)`,
      );
  }

  const d = preview.data;
  console.log('\n5 hành khách đầu:');
  console.table(
    d.passengers
      .slice(0, 5)
      .map(({ row, code, fullName, phone, busCode, joining }) => ({
        row,
        code,
        fullName,
        phone,
        busCode,
        joining,
      })),
  );
  console.log('Xe:');
  console.table(
    d.buses.map(({ row, code, plate, capacity }) => ({
      row,
      code,
      plate,
      capacity,
    })),
  );
  console.log('Round:');
  console.table(
    d.rounds.map(({ row, order, name, startAtRaw, startAt }) => ({
      row,
      order,
      name,
      startAtRaw,
      startAt,
    })),
  );
  console.log('Guide:');
  console.table(
    d.guides.map(({ row, email, fullName, phone }) => ({
      row,
      email,
      fullName,
      phone,
    })),
  );
  console.log(`Phân công: ${d.assignments.length} ô có Guide`);
  console.log(
    s.errors === 0
      ? '\n✅ Không có lỗi – có thể sang bước Xem lại.'
      : '\n❌ Còn lỗi – sửa trên Sheet rồi chạy lại.',
  );
}

main().catch((err: unknown) => {
  if (err instanceof SheetReadException) {
    console.error(`\n❌ ${err.code}: ${err.message}`);
  } else {
    console.error(err);
  }
  process.exit(1);
});
