import { Module } from '@nestjs/common';
import { RoundBackupService } from './round-backup.service.js';

/** Sao lưu điểm danh xuống PostgreSQL khi đóng Round (GĐ13–14 sẽ thêm khôi phục, thống kê) */
@Module({
  providers: [RoundBackupService],
  exports: [RoundBackupService],
})
export class BackupModule {}
