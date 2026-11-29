import { hostname } from 'node:os';
import { randomUUID } from 'node:crypto';
import {
  Injectable,
  Logger,
  OnApplicationShutdown,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import mqtt, { type IPublishPacket, type MqttClient } from 'mqtt';

export type MqttMessageHandler = (
  topic: string,
  payload: Buffer,
  packet: IPublishPacket,
) => unknown;

/**
 * Kết nối MQTT 5 của API (docs/tour-attendance-project-structure.md mục 4.2).
 * - Không chặn khởi động khi broker chưa chạy: tự kết nối lại, REST vẫn hoạt động.
 * - Đăng ký lại các subscription sau mỗi lần kết nối lại (clean session).
 */
@Injectable()
export class MqttService implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(MqttService.name);
  private client: MqttClient | null = null;
  private readonly subscriptions = new Map<string, MqttMessageHandler>();

  constructor(private readonly config: ConfigService) {}

  get enabled(): boolean {
    return this.config.get<boolean>('mqtt.enabled', true);
  }

  get connected(): boolean {
    return this.client?.connected ?? false;
  }

  onModuleInit(): void {
    if (!this.enabled) {
      this.logger.warn('MQTT_ENABLED=false – API không kết nối broker');
      return;
    }
    const url = this.config.get<string>('mqtt.url', 'mqtt://localhost:1883');
    const username = this.config.get<string>('mqtt.username') || undefined;
    const password = this.config.get<string>('mqtt.password') || undefined;
    this.logger.log(
      `Kết nối MQTT ${url.replace(/\/\/([^:@/]+):[^@/]+@/, '//$1:***@')}…`,
    );
    this.client = mqtt.connect(url, {
      protocolVersion: 5,
      clientId: `api-${hostname()}-${randomUUID().slice(0, 8)}`,
      username,
      password,
      clean: true,
      reconnectPeriod: 2000,
      connectTimeout: 10_000,
    });
    this.client.on('connect', () => {
      this.logger.log('✅ Đã kết nối MQTT');
      for (const topic of this.subscriptions.keys()) this.doSubscribe(topic);
    });
    this.client.on('reconnect', () =>
      this.logger.debug('Đang kết nối lại MQTT…'),
    );
    this.client.on('error', (err) =>
      this.logger.warn(`Lỗi MQTT: ${err.message}`),
    );
    this.client.on('message', (topic, payload, packet) => {
      void this.dispatch(topic, payload, packet);
    });
  }

  async onApplicationShutdown(): Promise<void> {
    if (!this.client) return;
    await this.client.endAsync().catch(() => undefined);
    this.client = null;
  }

  /** Đăng ký topic (hỗ trợ `$share/<group>/...`); handler giữ qua các lần kết nối lại */
  subscribe(filter: string, handler: MqttMessageHandler): void {
    this.subscriptions.set(filter, handler);
    if (this.client?.connected) this.doSubscribe(filter);
  }

  /**
   * Gửi tin QoS 1. Khi đang mất kết nối, mqtt.js giữ tin trong hàng đợi và gửi khi kết nối lại.
   * Trả false nếu MQTT bị tắt.
   */
  async publish(
    topic: string,
    payload: unknown,
    options: { retain?: boolean } = {},
  ): Promise<boolean> {
    if (!this.client) return false;
    const body =
      typeof payload === 'string' ? payload : JSON.stringify(payload);
    try {
      await this.client.publishAsync(topic, body, {
        qos: 1,
        retain: options.retain ?? false,
      });
      return true;
    } catch (err) {
      this.logger.warn(`Không gửi được ${topic}: ${(err as Error).message}`);
      return false;
    }
  }

  private doSubscribe(filter: string): void {
    this.client?.subscribe(filter, { qos: 1 }, (err, granted) => {
      const code = granted?.[0]?.qos;
      if (err || code === undefined || code > 2) {
        this.logger.error(
          `Không đăng ký được ${filter}: ${err?.message ?? `mã ${code}`}`,
        );
        return;
      }
      this.logger.log(`Đã đăng ký ${filter}`);
    });
  }

  private async dispatch(
    topic: string,
    payload: Buffer,
    packet: IPublishPacket,
  ): Promise<void> {
    for (const [filter, handler] of this.subscriptions) {
      if (!matches(filter, topic)) continue;
      try {
        await handler(topic, payload, packet);
      } catch (err) {
        this.logger.error(
          `Lỗi xử lý tin ${topic}: ${(err as Error).message}`,
          (err as Error).stack,
        );
      }
    }
  }
}

/** So topic với filter MQTT (+, #); bỏ tiền tố $share/<group>/ */
export function matches(filter: string, topic: string): boolean {
  const f = filter.startsWith('$share/')
    ? filter.split('/').slice(2).join('/')
    : filter;
  const fp = f.split('/');
  const tp = topic.split('/');
  for (let i = 0; i < fp.length; i += 1) {
    if (fp[i] === '#') return true;
    if (i >= tp.length) return false;
    if (fp[i] !== '+' && fp[i] !== tp[i]) return false;
  }
  return fp.length === tp.length;
}
