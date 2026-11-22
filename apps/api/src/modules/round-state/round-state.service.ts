import { Injectable, Logger } from '@nestjs/common';
import { RedisKeys, type AttendanceStatus } from '@tour/shared';
import { RedisService } from '../../common/redis/redis.service.js';

export interface PassengerState {
  tripPassengerId: string;
  /** NULL chỉ khi EXCUSED (docs/database.md mục 4.8) */
  assignedTripBusId: string | null;
  actualTripBusId: string | null;
  status: AttendanceStatus;
  /** Lý do khi EXCUSED */
  excuseReason?: string | null;
  version: number;
}

@Injectable()
export class RoundStateService {
  private readonly logger = new Logger(RoundStateService.name);

  constructor(private readonly redisService: RedisService) {}

  /**
   * Khởi tạo trạng thái ban đầu cho Round (nạp danh sách hành khách vào Redis Hash)
   */
  async initializeRoundState(
    roundId: string,
    passengers: PassengerState[],
  ): Promise<void> {
    const key = RedisKeys.roundState(roundId);
    const seqKey = RedisKeys.roundSeq(roundId);

    const client = this.redisService.getClient();
    const pipeline = client.pipeline();

    // Reset sequence counter về 0
    pipeline.set(seqKey, '0');

    // Nạp từng hành khách vào Redis Hash
    for (const p of passengers) {
      pipeline.hset(key, p.tripPassengerId, JSON.stringify(p));
    }

    await pipeline.exec();
    this.logger.log(
      `Đã khởi tạo ${passengers.length} hành khách vào Redis cho Round: ${roundId}`,
    );
  }

  /**
   * Đọc toàn bộ snapshot trạng thái của một Round từ Redis
   */
  async getRoundSnapshot(
    roundId: string,
  ): Promise<Record<string, PassengerState>> {
    const key = RedisKeys.roundState(roundId);
    const rawData = await this.redisService.hgetall(key);

    const result: Record<string, PassengerState> = {};
    for (const [passengerId, jsonStr] of Object.entries(rawData)) {
      try {
        if (typeof jsonStr === 'string') {
          result[passengerId] = JSON.parse(jsonStr);
        }
      } catch (e) {
        this.logger.error(
          `Lỗi parse JSON cho passenger ${passengerId}: ${(e as Error).message}`,
        );
      }
    }
    return result;
  }

  /**
   * Lấy Distributed Lock khi đóng Round (chống nhiều node gọi đồng thời)
   */
  async acquireLock(roundId: string, ttlSeconds = 30): Promise<boolean> {
    const lockKey = RedisKeys.lock(roundId);
    const result = await this.redisService
      .getClient()
      .set(lockKey, 'LOCKED', 'EX', ttlSeconds, 'NX');
    return result === 'OK';
  }

  /**
   * Giải phóng Lock sau khi đóng Round xong
   */
  async releaseLock(roundId: string): Promise<void> {
    const lockKey = RedisKeys.lock(roundId);
    await this.redisService.del(lockKey);
  }
}
