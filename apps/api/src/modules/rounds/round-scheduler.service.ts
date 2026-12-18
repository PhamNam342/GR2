import {
  HttpException,
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SchedulerKeys } from '@tour/shared';
import { RedisService } from '../../common/redis/redis.service.js';
import { SYSTEM_ACTOR } from '../../common/access/access-actor.js';
import { RoundsService } from './rounds.service.js';

/**
 * Tự mở Round đúng giờ scheduled_at (quyết định thiết kế: Round tự mở, Admin có thể mở sớm).
 * - Mỗi lần chạy mở Round quá giờ SỚM NHẤT của mỗi Trip; Round đang mở trước đó được đóng
 *   (khách chưa điểm danh thành Vắng).
 * - Round quá giờ lâu hơn ROUND_AUTO_OPEN_GRACE_MIN không tự mở (vd. Trip tạo sau giờ Round).
 * - Nhiều bản API: khóa Redis cho mỗi lượt chạy; UPDATE … WHERE status = 'DRAFT' chặn mở trùng.
 */
@Injectable()
export class RoundSchedulerService
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(RoundSchedulerService.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly rounds: RoundsService,
    private readonly redis: RedisService,
    private readonly config: ConfigService,
  ) {}

  onApplicationBootstrap(): void {
    if (!this.config.get<boolean>('rounds.schedulerEnabled', true)) {
      this.logger.warn('ROUND_SCHEDULER_ENABLED=false – không tự mở Round');
      return;
    }
    const interval = this.config.get<number>(
      'rounds.schedulerIntervalMs',
      30_000,
    );
    this.timer = setInterval(() => void this.tick(), interval);
    this.timer.unref();
    void this.tick();
  }

  onApplicationShutdown(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Một lượt kiểm tra; trả về các Round đã mở */
  async tick(now = new Date()): Promise<string[]> {
    if (this.running) return [];
    this.running = true;
    const opened: string[] = [];
    try {
      const interval = this.config.get<number>(
        'rounds.schedulerIntervalMs',
        30_000,
      );
      const got = await this.redis
        .getClient()
        .set(
          SchedulerKeys.roundTick(),
          '1',
          'PX',
          Math.max(interval - 500, 1000),
          'NX',
        );
      if (got !== 'OK') return opened;

      for (const due of await this.rounds.findDueRounds(now)) {
        try {
          await this.rounds.open(due.round_id, SYSTEM_ACTOR, {
            closePrevious: true,
          });
          opened.push(due.round_id);
        } catch (err) {
          // 409 = bản API khác vừa mở / đang đóng → lượt sau xử lý tiếp
          const level = err instanceof HttpException ? 'warn' : 'error';
          this.logger[level](
            `Không tự mở được Round ${due.round_id}: ${(err as Error).message}`,
          );
        }
      }
    } catch (err) {
      this.logger.error(`Lỗi lịch mở Round: ${(err as Error).message}`);
    } finally {
      this.running = false;
    }
    return opened;
  }
}
