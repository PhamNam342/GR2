import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  RedisKeys,
  type EventResult,
  type PassengerRoundState,
} from '@tour/shared';
import type { Redis } from 'ioredis';
import { RedisService } from '../../common/redis/redis.service.js';
import {
  APPLY_ATTENDANCE_LUA,
  BEGIN_CLOSE_LUA,
  RELEASE_LOCK_LUA,
} from './round-state.lua.js';

/** Các trường được phép đổi bằng một lệnh (không có version – Lua tự tăng) */
export type StatePatch = Partial<
  Omit<PassengerRoundState, 'tripPassengerId' | 'version'>
>;

export type ApplyOutcome =
  | {
      result: Extract<EventResult, 'APPLIED' | 'CONFLICT'>;
      seq: number;
      state: PassengerRoundState;
      duplicate: boolean;
    }
  | {
      result: 'REJECTED';
      reason: 'ROUND_NOT_OPEN' | 'NOT_IN_ROUND' | 'ASSIGNED_BUS_REQUIRED';
    };

/** Một dòng trong Stream round:{id}:events – chờ ghi PostgreSQL khi đóng Round */
export interface StreamEvent {
  seq: number;
  result: Extract<EventResult, 'APPLIED' | 'CONFLICT'>;
  appliedVersion: number | null;
  event: Record<string, unknown>;
}

export interface RoundCloseData {
  /** false → Redis không còn state (hết hạn / bị xóa): đóng bằng dữ liệu PostgreSQL */
  hasState: boolean;
  states: PassengerRoundState[];
  events: StreamEvent[];
  lastSeq: number;
}

type RedisWithScripts = Redis & {
  applyAttendance(
    state: string,
    events: string,
    seq: string,
    dedupe: string,
    meta: string,
    tripPassengerId: string,
    baseVersion: string,
    patch: string,
    event: string,
    ttl: string,
  ): Promise<string[]>;
  beginRoundClose(meta: string): Promise<string | null>;
  releaseRoundLock(lock: string, token: string): Promise<number>;
};

/**
 * Trạng thái điểm danh của Round đang mở, nằm trong Redis
 * (docs/tour-attendance-project-structure.md mục 4.4–4.5, docs/database.md mục 4.8).
 * Mọi khóa có TTL vì Redis chạy noeviction.
 */
@Injectable()
export class RoundStateService {
  private scriptsReady = false;

  constructor(
    private readonly redisService: RedisService,
    private readonly config: ConfigService,
  ) {}

  private get ttlSec(): number {
    return this.config.get<number>('rounds.stateTtlSec', 7 * 24 * 3600);
  }

  private client(): RedisWithScripts {
    const client = this.redisService.getClient() as RedisWithScripts;
    if (!this.scriptsReady) {
      // defineCommand dùng EVALSHA, tự nạp lại script khi Redis báo NOSCRIPT; keyPrefix áp cho KEYS[]
      client.defineCommand('applyAttendance', {
        numberOfKeys: 5,
        lua: APPLY_ATTENDANCE_LUA,
      });
      client.defineCommand('beginRoundClose', {
        numberOfKeys: 1,
        lua: BEGIN_CLOSE_LUA,
      });
      client.defineCommand('releaseRoundLock', {
        numberOfKeys: 1,
        lua: RELEASE_LOCK_LUA,
      });
      this.scriptsReady = true;
    }
    return client;
  }

  /** Nạp trạng thái ban đầu khi mở Round (xóa sạch dữ liệu cũ của Round này nếu còn) */
  async initialize(
    roundId: string,
    tripId: string,
    states: PassengerRoundState[],
    tripBusIds: string[],
  ): Promise<void> {
    const keys = this.roundKeys(roundId);
    const multi = this.client().multi();
    multi.del(keys.state, keys.events, keys.seq, keys.meta, keys.buses);
    if (states.length > 0) {
      multi.hset(
        keys.state,
        Object.fromEntries(
          states.map((s) => [s.tripPassengerId, JSON.stringify(s)]),
        ),
      );
    }
    multi.set(keys.seq, '0', 'EX', this.ttlSec);
    multi.hset(keys.meta, { tripId, status: 'OPENED' });
    if (tripBusIds.length > 0) multi.sadd(keys.buses, ...tripBusIds);
    for (const key of [keys.state, keys.meta, keys.buses]) {
      multi.expire(key, this.ttlSec);
    }
    const res = await multi.exec();
    const failed = res?.find(([err]) => err);
    if (failed) throw failed[0];
  }

  /** { tripId, status } của Round trong Redis; null nếu Round không mở */
  async getMeta(
    roundId: string,
  ): Promise<{ tripId: string; status: 'OPENED' | 'CLOSING' } | null> {
    const meta = await this.client().hgetall(RedisKeys.meta(roundId));
    if (!meta.tripId || !meta.status) return null;
    return { tripId: meta.tripId, status: meta.status as 'OPENED' | 'CLOSING' };
  }

  async isTripBus(roundId: string, tripBusId: string): Promise<boolean> {
    return (
      (await this.client().sismember(RedisKeys.buses(roundId), tripBusId)) === 1
    );
  }

  /** Áp dụng một lệnh – nguyên tử: chống trùng, so version, cập nhật State, ghi Stream */
  async apply(
    roundId: string,
    eventId: string,
    tripPassengerId: string,
    baseVersion: number,
    patch: StatePatch,
    event: Record<string, unknown>,
  ): Promise<ApplyOutcome> {
    const keys = this.roundKeys(roundId);
    const reply = await this.client().applyAttendance(
      keys.state,
      keys.events,
      keys.seq,
      RedisKeys.dedupe(roundId, eventId),
      keys.meta,
      tripPassengerId,
      String(baseVersion),
      JSON.stringify(patch),
      JSON.stringify(event),
      String(this.ttlSec),
    );
    const [kind, a, b] = reply;
    if (kind === 'REJECTED') {
      return {
        result: 'REJECTED',
        reason: a as
          'ROUND_NOT_OPEN' | 'NOT_IN_ROUND' | 'ASSIGNED_BUS_REQUIRED',
      };
    }
    if (kind === 'DUPLICATE') {
      const stored = JSON.parse(a) as {
        result: 'APPLIED' | 'CONFLICT';
        seq: number;
        state: PassengerRoundState;
      };
      return {
        result: stored.result,
        seq: stored.seq,
        state: normalizeState(stored.state),
        duplicate: true,
      };
    }
    return {
      result: kind as 'APPLIED' | 'CONFLICT',
      seq: Number(a),
      state: normalizeState(JSON.parse(b) as PassengerRoundState),
      duplicate: false,
    };
  }

  /** Toàn bộ trạng thái + số thứ tự Event mới nhất (snapshot cho client) */
  async getSnapshot(
    roundId: string,
  ): Promise<{ states: PassengerRoundState[]; lastSeq: number }> {
    const keys = this.roundKeys(roundId);
    const [raw, seq] = await Promise.all([
      this.client().hgetall(keys.state),
      this.client().get(keys.seq),
    ]);
    return {
      states: Object.values(raw).map((json) =>
        normalizeState(JSON.parse(json) as PassengerRoundState),
      ),
      lastSeq: Number(seq ?? 0),
    };
  }

  /** Khóa đóng Round (SET NX PX + token). Trả token, hoặc null nếu bản API khác đang giữ */
  async acquireLock(roundId: string, ttlMs: number): Promise<string | null> {
    const token = randomUUID();
    const ok = await this.client().set(
      RedisKeys.lock(roundId),
      token,
      'PX',
      ttlMs,
      'NX',
    );
    return ok === 'OK' ? token : null;
  }

  async releaseLock(roundId: string, token: string): Promise<void> {
    await this.client().releaseRoundLock(RedisKeys.lock(roundId), token);
  }

  /**
   * Chặn lệnh mới rồi đọc toàn bộ State + Stream để ghi PostgreSQL.
   * Gọi khi đang giữ khóa đóng Round.
   */
  async beginClose(roundId: string): Promise<RoundCloseData> {
    const keys = this.roundKeys(roundId);
    const before = await this.client().beginRoundClose(keys.meta);
    if (before !== 'OPENED' && before !== 'CLOSING') {
      return { hasState: false, states: [], events: [], lastSeq: 0 };
    }
    const [{ states, lastSeq }, entries] = await Promise.all([
      this.getSnapshot(roundId),
      this.client().xrange(keys.events, '-', '+'),
    ]);
    const events: StreamEvent[] = entries.map(([, fields]) => {
      const f: Record<string, string> = {};
      for (let i = 0; i < fields.length; i += 2) f[fields[i]] = fields[i + 1];
      return {
        seq: Number(f.seq),
        result: f.result as 'APPLIED' | 'CONFLICT',
        appliedVersion: f.applied ? Number(f.applied) : null,
        event: JSON.parse(f.event) as Record<string, unknown>,
      };
    });
    return { hasState: true, states, events, lastSeq };
  }

  /** Ghi PostgreSQL lỗi → mở lại để Guide điểm danh tiếp, dữ liệu vẫn nguyên trong Redis */
  async abortClose(roundId: string): Promise<void> {
    await this.client().hset(RedisKeys.meta(roundId), 'status', 'OPENED');
  }

  /** Đã ghi PostgreSQL xong → xóa dữ liệu Round (khóa chống trùng tự hết hạn) */
  async clear(roundId: string): Promise<void> {
    const keys = this.roundKeys(roundId);
    await this.client().del(
      keys.state,
      keys.events,
      keys.seq,
      keys.meta,
      keys.buses,
    );
  }

  private roundKeys(roundId: string) {
    return {
      state: RedisKeys.roundState(roundId),
      events: RedisKeys.roundEvents(roundId),
      seq: RedisKeys.roundSeq(roundId),
      meta: RedisKeys.meta(roundId),
      buses: RedisKeys.buses(roundId),
    };
  }
}

/** Đảm bảo đủ trường (dữ liệu cũ trong Redis có thể thiếu updatedBy/updatedAt) */
function normalizeState(s: PassengerRoundState): PassengerRoundState {
  return {
    tripPassengerId: s.tripPassengerId,
    assignedTripBusId: s.assignedTripBusId ?? null,
    actualTripBusId: s.actualTripBusId ?? null,
    status: s.status,
    excuseReason: s.excuseReason ?? null,
    version: Number(s.version),
    updatedBy: s.updatedBy ?? null,
    updatedAt: s.updatedAt ?? null,
  };
}
