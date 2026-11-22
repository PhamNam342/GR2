import { registerAs } from '@nestjs/config';
import { parsePositiveInt } from '../common/utils/duration.util.js';

/**
 * Service account đọc Google Sheet (modules/sheets/README.md mục 3).
 * Private key trong .env viết trên một dòng với ký tự "\n" → đổi lại thành xuống dòng thật.
 */
export default registerAs('google', () => ({
  serviceAccountEmail: (process.env.GOOGLE_SA_EMAIL ?? '')
    .trim()
    .replace(/^"|"$/g, ''),
  privateKey: (process.env.GOOGLE_SA_PRIVATE_KEY ?? '')
    .trim()
    .replace(/^"|"$/g, '')
    .replace(/\\n/g, '\n'),
  /**
   * Thư mục (nên nằm trong Shared Drive) để hệ thống tạo Sheet cho Trip nhập thủ công.
   * Service account không có dung lượng My Drive riêng nên thiếu biến này thường tạo Sheet thất bại.
   */
  sheetsFolderId: (process.env.GOOGLE_SHEETS_FOLDER_ID ?? '').trim(),
  sheetsReadTimeoutMs: parsePositiveInt(
    process.env.SHEETS_READ_TIMEOUT_MS,
    10000,
  ),
}));
