import { AppDataSource } from '../apps/api/dist/database/data-source.js';

async function run() {
  console.log('🚀 Đang chuẩn bị chạy migration qua TypeORM...');
  try {
    await AppDataSource.initialize();
    console.log('✅ Đã kết nối tới CSDL. Đang kiểm tra các file migration chưa chạy...');

    const migrations = await AppDataSource.runMigrations();

    if (migrations.length === 0) {
      console.log('✨ Không có migration nào mới cần chạy (CSDL đã ở phiên bản mới nhất).');
    } else {
      console.log(`🎉 Đã áp dụng thành công ${migrations.length} migration:`);
      for (const m of migrations) {
        console.log(`   - 📄 [UP] ${m.name}`);
      }
    }
  } catch (err) {
    console.error('❌ Lỗi khi chạy migration:', err);
    process.exit(1);
  } finally {
    await AppDataSource.destroy();
  }
}

run();
