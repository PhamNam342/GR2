import { AppDataSource } from '../apps/api/dist/database/data-source.js';

async function revert() {
  console.log('↩️  Đang chuẩn bị hoàn tác (revert) migration gần nhất...');
  try {
    await AppDataSource.initialize();
    console.log('✅ Đã kết nối tới CSDL. Đang hoàn tác migration...');

    await AppDataSource.undoLastMigration();
    console.log('🎉 Đã hoàn tác (DOWN) thành công migration gần nhất!');
  } catch (err) {
    console.error('❌ Lỗi khi hoàn tác migration:', err);
    process.exit(1);
  } finally {
    await AppDataSource.destroy();
  }
}

revert();
