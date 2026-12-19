import {
  HttpException,
  Injectable,
  Logger,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  AttendanceCommandSchema,
  MQTT_AUTH_PROPERTY,
  MqttTopics,
  type AttendanceCommand,
  type AttendanceEventMessage,
} from '@tour/shared';
import type { IPublishPacket } from 'mqtt';
import type { JwtPayload } from '../../common/decorators/current-user.decorator.js';
import { verifyAccessToken } from '../../common/guards/jwt-auth.guard.js';
import { TokenStoreService } from '../auth/token-store.service.js';
import { MqttService } from '../realtime/mqtt.service.js';
import {
  RoundStateService,
  type StatePatch,
} from '../round-state/round-state.service.js';
import { TripAccessService } from '../trips/access/trip-access.service.js';

const COMMAND_TOPIC = /^tour\/([^/]+)\/round\/([^/]+)\/commands$/;

/** Lý do từ chối – gửi riêng cho người gửi qua topic notify */
export type RejectReason =
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'INVALID_COMMAND'
  | 'ROUND_MISMATCH'
  | 'ROUND_NOT_OPEN'
  | 'NOT_IN_ROUND'
  | 'UNKNOWN_BUS'
  | 'ASSIGNED_BUS_REQUIRED';

class CommandRejected extends Error {
  constructor(
    readonly reason: RejectReason,
    message: string,
  ) {
    super(message);
  }
}

/**
 * Xử lý lệnh điểm danh từ app qua MQTT (topic tour/{tripId}/round/{roundId}/commands).
 * API đăng ký bằng shared subscription → chạy nhiều bản API, mỗi lệnh chỉ một bản xử lý.
 *
 * Lệnh của một Round được xử lý tuần tự trong mỗi bản API (giữ đúng thứ tự gửi của client);
 * giữa các bản API, script Lua trong Redis đảm bảo đúng (so version).
 */
@Injectable()
export class AttendanceCommandHandler implements OnModuleInit {
  private readonly logger = new Logger(AttendanceCommandHandler.name);
  private readonly queues = new Map<string, Promise<unknown>>();

  constructor(
    private readonly mqtt: MqttService,
    private readonly state: RoundStateService,
    private readonly access: TripAccessService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly tokenStore: TokenStoreService,
  ) {}

  onModuleInit(): void {
    this.mqtt.subscribe(
      MqttTopics.apiSharedCommands(),
      (topic, payload, packet) => this.enqueue(topic, payload, packet),
    );
  }

  /** Xếp hàng theo Round; trả Promise hoàn tất khi lệnh này xử lý xong (dùng trong test) */
  enqueue(
    topic: string,
    payload: Buffer,
    packet?: Pick<IPublishPacket, 'properties'>,
  ): Promise<AttendanceEventMessage | null> {
    const key = COMMAND_TOPIC.exec(topic)?.[2] ?? topic;
    const prev = this.queues.get(key) ?? Promise.resolve();
    const next = prev.then(() => this.handle(topic, payload, packet));
    const tail = next.catch(() => undefined);
    this.queues.set(key, tail);
    void tail.then(() => {
      if (this.queues.get(key) === tail) this.queues.delete(key);
    });
    return next;
  }

  async handle(
    topic: string,
    payload: Buffer,
    packet?: Pick<IPublishPacket, 'properties'>,
  ): Promise<AttendanceEventMessage | null> {
    const match = COMMAND_TOPIC.exec(topic);
    if (!match) return null;
    const [, tripId, roundId] = match;
    const serverTs = new Date().toISOString();

    let user: JwtPayload | null = null;
    let command: AttendanceCommand | null = null;
    // eventId để client khớp phản hồi, kể cả khi lệnh sai định dạng
    const rawEventId = peekEventId(payload);
    try {
      user = await this.authenticate(packet);
      command = this.parse(payload, roundId);
      return await this.apply(tripId, roundId, command, user, serverTs);
    } catch (err) {
      if (!(err instanceof CommandRejected)) throw err;
      this.logger.warn(
        `Từ chối lệnh ${command?.eventId ?? '?'} (${topic}) của ${user?.sub ?? 'ẩn danh'}: ${err.reason} – ${err.message}`,
      );
      if (!user) return null; // không biết người gửi → không có nơi trả lời
      const rejected = this.message(
        tripId,
        roundId,
        command,
        user.sub,
        serverTs,
        {
          result: 'REJECTED',
          state: null,
          reason: err.reason,
          ...(command ? {} : { eventId: rawEventId }),
        },
      );
      await this.mqtt.publish(MqttTopics.notify(tripId, user.sub), rejected);
      return rejected;
    }
  }

  private async authenticate(
    packet?: Pick<IPublishPacket, 'properties'>,
  ): Promise<JwtPayload> {
    const raw = packet?.properties?.userProperties?.[MQTT_AUTH_PROPERTY];
    const header = Array.isArray(raw) ? raw[0] : raw;
    const [type, token] = (header ?? '').split(' ');
    if (type !== 'Bearer' || !token) {
      throw new CommandRejected(
        'UNAUTHENTICATED',
        `Thiếu user property "${MQTT_AUTH_PROPERTY}: Bearer <token>"`,
      );
    }
    try {
      return await verifyAccessToken(
        token,
        this.jwt,
        this.config,
        this.tokenStore,
        this.logger,
      );
    } catch (err) {
      throw new CommandRejected(
        'UNAUTHENTICATED',
        err instanceof HttpException ? err.message : 'Token không hợp lệ',
      );
    }
  }

  private parse(payload: Buffer, roundId: string): AttendanceCommand {
    let json: unknown;
    try {
      json = JSON.parse(payload.toString('utf8'));
    } catch {
      throw new CommandRejected('INVALID_COMMAND', 'Payload không phải JSON');
    }
    const parsed = AttendanceCommandSchema.safeParse(json);
    if (!parsed.success) {
      const first = parsed.error.issues[0];
      throw new CommandRejected(
        'INVALID_COMMAND',
        `${first.path.join('.') || 'payload'}: ${first.message}`,
      );
    }
    const cmd = parsed.data as AttendanceCommand;
    if (cmd.roundId !== roundId) {
      throw new CommandRejected(
        'ROUND_MISMATCH',
        'roundId trong lệnh khác topic',
      );
    }
    if (cmd.type === 'ATTENDANCE_MARKED') {
      if (!cmd.newAttendanceStatus) {
        throw new CommandRejected(
          'INVALID_COMMAND',
          'ATTENDANCE_MARKED cần newAttendanceStatus',
        );
      }
      if (cmd.newAssignedTripBusId !== undefined) {
        throw new CommandRejected(
          'INVALID_COMMAND',
          'Đổi xe xếp dùng lệnh ASSIGNMENT_CHANGED',
        );
      }
    } else {
      if (cmd.newAttendanceStatus !== undefined) {
        throw new CommandRejected(
          'INVALID_COMMAND',
          'ASSIGNMENT_CHANGED không kèm newAttendanceStatus',
        );
      }
      if (
        cmd.newAssignedTripBusId === undefined &&
        cmd.newActualTripBusId === undefined
      ) {
        throw new CommandRejected(
          'INVALID_COMMAND',
          'ASSIGNMENT_CHANGED cần newAssignedTripBusId hoặc newActualTripBusId',
        );
      }
    }
    return cmd;
  }

  private async apply(
    tripId: string,
    roundId: string,
    cmd: AttendanceCommand,
    user: JwtPayload,
    serverTs: string,
  ): Promise<AttendanceEventMessage> {
    const meta = await this.state.getMeta(roundId);
    if (!meta || meta.tripId !== tripId) {
      throw new CommandRejected(
        'ROUND_NOT_OPEN',
        'Round chưa mở, đã đóng hoặc không thuộc Trip',
      );
    }
    const role = user.role === 'ADMIN' ? 'ADMIN' : 'GUIDE';
    if (
      !(await this.access.canAccessTrip(tripId, { userId: user.sub, role }))
    ) {
      throw new CommandRejected(
        'FORBIDDEN',
        'Không được phân công trong Trip này',
      );
    }
    for (const busId of [cmd.newAssignedTripBusId, cmd.newActualTripBusId]) {
      if (busId && !(await this.state.isTripBus(roundId, busId))) {
        throw new CommandRejected(
          'UNKNOWN_BUS',
          `Xe ${busId} không thuộc Trip`,
        );
      }
    }

    const patch: StatePatch = { updatedBy: user.sub, updatedAt: serverTs };
    if (cmd.type === 'ATTENDANCE_MARKED') {
      patch.status = cmd.newAttendanceStatus;
      patch.excuseReason =
        cmd.newAttendanceStatus === 'EXCUSED'
          ? (cmd.excuseReason ?? null)
          : null;
    } else if (cmd.newAssignedTripBusId !== undefined) {
      patch.assignedTripBusId = cmd.newAssignedTripBusId;
    }
    if (cmd.newActualTripBusId !== undefined) {
      patch.actualTripBusId = cmd.newActualTripBusId;
    }

    // Lưu vào Stream để ghi round_events khi đóng Round
    const event = {
      ...cmd,
      source: 'MOBILE',
      createdBy: user.sub,
      serverTs,
    };
    const outcome = await this.state.apply(
      roundId,
      cmd.eventId,
      cmd.tripPassengerId,
      cmd.baseVersion,
      patch,
      event,
    );
    if (outcome.result === 'REJECTED') {
      throw new CommandRejected(outcome.reason, outcome.reason);
    }

    const message = this.message(tripId, roundId, cmd, user.sub, serverTs, {
      result: outcome.result,
      roundSeq: outcome.seq,
      appliedVersion:
        outcome.result === 'APPLIED' ? outcome.state.version : null,
      state: outcome.state,
    });
    // Mọi client của Round nhận Event (kể cả bản gửi lại khi trùng: kết quả như lần đầu)
    await this.mqtt.publish(MqttTopics.events(tripId, roundId), message);
    return message;
  }

  private message(
    tripId: string,
    roundId: string,
    cmd: AttendanceCommand | null,
    userId: string,
    serverTs: string,
    extra: Partial<AttendanceEventMessage> &
      Pick<AttendanceEventMessage, 'result' | 'state'>,
  ): AttendanceEventMessage {
    return {
      eventId: cmd?.eventId ?? '',
      roundId,
      tripPassengerId: cmd?.tripPassengerId ?? '',
      type: cmd?.type ?? 'ATTENDANCE_MARKED',
      baseVersion: cmd?.baseVersion ?? 0,
      ...(cmd?.newAttendanceStatus
        ? { newAttendanceStatus: cmd.newAttendanceStatus }
        : {}),
      ...(cmd?.excuseReason ? { excuseReason: cmd.excuseReason } : {}),
      ...(cmd?.newAssignedTripBusId
        ? { newAssignedTripBusId: cmd.newAssignedTripBusId }
        : {}),
      ...(cmd?.newActualTripBusId !== undefined
        ? { newActualTripBusId: cmd.newActualTripBusId }
        : {}),
      isOffline: cmd?.isOffline ?? false,
      clientTs: cmd?.clientTs ?? serverTs,
      appliedVersion: null,
      roundSeq: 0,
      source: 'MOBILE',
      createdBy: userId,
      serverTs,
      ...extra,
    };
  }
}

function peekEventId(payload: Buffer): string {
  try {
    const json = JSON.parse(payload.toString('utf8')) as { eventId?: unknown };
    return typeof json.eventId === 'string' ? json.eventId.slice(0, 64) : '';
  } catch {
    return '';
  }
}
