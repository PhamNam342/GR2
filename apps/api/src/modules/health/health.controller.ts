import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { RedisService } from '../../common/redis/redis.service.js';
import type { Response } from 'express';
import { SkipRateLimit } from '../../common/rate-limit/rate-limit.decorator.js';

@SkipRateLimit()
@Controller('health')
export class HealthController {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly redisService: RedisService,
  ) {}

  @Get('live')
  live() {
    return { status: 'UP', timestamp: new Date().toISOString() };
  }

  @Get('ready')
  async ready(@Res({ passthrough: true }) res: Response) {
    let postgresStatus = 'DOWN';
    let redisStatus = 'DOWN';

    try {
      if (this.dataSource.isInitialized) {
        await this.dataSource.query('SELECT 1');
        postgresStatus = 'UP';
      }
    } catch {
      postgresStatus = 'DOWN';
    }

    try {
      const isRedisPong = await this.redisService.ping();
      if (isRedisPong) {
        redisStatus = 'UP';
      }
    } catch {
      redisStatus = 'DOWN';
    }

    const isReady = postgresStatus === 'UP' && redisStatus === 'UP';

    if (!isReady) {
      res.status(HttpStatus.SERVICE_UNAVAILABLE);
    }

    return {
      status: isReady ? 'READY' : 'DEGRADED',
      timestamp: new Date().toISOString(),
      services: {
        postgres: postgresStatus,
        redis: redisStatus,
      },
    };
  }
}
