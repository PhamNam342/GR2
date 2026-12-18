import mqtt from 'mqtt/dist/mqtt.esm.js';
import type { IClientPublishOptions, MqttClient } from 'mqtt';
import { MQTT_AUTH_PROPERTY } from '@tour/shared';
import { getAccessToken } from '../lib/api';
import { MQTT_WS_URL } from '../lib/config';

export type ConnectionState = 'connecting' | 'online' | 'offline';
type MessageHandler = (topic: string, body: unknown) => void;

/**
 * Một kết nối MQTT (WebSocket) cho cả app.
 * - Tự kết nối lại; sau mỗi lần kết nối đăng ký lại topic và báo cho các listener (gửi lại outbox).
 * - Lệnh gửi kèm access token trong MQTT 5 user property `authorization`.
 */
class Realtime {
  private client: MqttClient | null = null;
  private readonly topics = new Map<string, Set<MessageHandler>>();
  private readonly stateListeners = new Set<(s: ConnectionState) => void>();
  private readonly connectListeners = new Set<() => void>();
  state: ConnectionState = 'offline';

  private ensure(): MqttClient {
    if (this.client) return this.client;
    const client = mqtt.connect(MQTT_WS_URL, {
      protocolVersion: 5,
      clientId: `guide-${Math.random().toString(36).slice(2, 10)}`,
      clean: true,
      reconnectPeriod: 2000,
      connectTimeout: 8000,
      keepalive: 30,
      forceNativeWebSocket: true,
    });
    this.setState('connecting');
    client.on('connect', () => {
      this.setState('online');
      const filters = [...this.topics.keys()];
      if (filters.length) client.subscribe(filters, { qos: 1 });
      this.connectListeners.forEach(l => l());
    });
    client.on('reconnect', () => this.setState('connecting'));
    client.on('offline', () => this.setState('offline'));
    client.on('close', () => this.setState(client.reconnecting ? 'connecting' : 'offline'));
    client.on('error', () => undefined);
    client.on('message', (topic, payload) => {
      let body: unknown;
      try {
        body = JSON.parse(payload.toString());
      } catch {
        return;
      }
      for (const [filter, handlers] of this.topics) {
        if (matches(filter, topic)) handlers.forEach(h => h(topic, body));
      }
    });
    this.client = client;
    return client;
  }

  private setState(s: ConnectionState) {
    if (this.state === s) return;
    this.state = s;
    this.stateListeners.forEach(l => l(s));
  }

  subscribe(filter: string, handler: MessageHandler): () => void {
    const client = this.ensure();
    let set = this.topics.get(filter);
    if (!set) {
      set = new Set();
      this.topics.set(filter, set);
      if (client.connected) client.subscribe(filter, { qos: 1 });
    }
    set.add(handler);
    return () => {
      const s = this.topics.get(filter);
      s?.delete(handler);
      if (s && s.size === 0) {
        this.topics.delete(filter);
        this.client?.unsubscribe(filter);
      }
    };
  }

  onState(listener: (s: ConnectionState) => void): () => void {
    this.ensure();
    this.stateListeners.add(listener);
    return () => this.stateListeners.delete(listener);
  }

  onConnect(listener: () => void): () => void {
    this.connectListeners.add(listener);
    return () => this.connectListeners.delete(listener);
  }

  get connected(): boolean {
    return this.client?.connected ?? false;
  }

  /** Gửi lệnh QoS 1 kèm token; false nếu đang mất kết nối (lệnh vẫn nằm trong outbox) */
  async publishCommand(topic: string, body: unknown): Promise<boolean> {
    const client = this.ensure();
    if (!client.connected) return false;
    const token = await getAccessToken();
    if (!token) return false;
    const options: IClientPublishOptions = {
      qos: 1,
      properties: { userProperties: { [MQTT_AUTH_PROPERTY]: `Bearer ${token}` } },
    };
    try {
      await client.publishAsync(topic, JSON.stringify(body), options);
      return true;
    } catch {
      return false;
    }
  }

  /** Đăng xuất: ngắt kết nối, xóa đăng ký */
  disconnect(): void {
    this.client?.end(true);
    this.client = null;
    this.topics.clear();
    this.setState('offline');
  }
}

export const realtime = new Realtime();

export function matches(filter: string, topic: string): boolean {
  const f = filter.split('/');
  const t = topic.split('/');
  for (let i = 0; i < f.length; i += 1) {
    if (f[i] === '#') return true;
    if (i >= t.length || (f[i] !== '+' && f[i] !== t[i])) return false;
  }
  return f.length === t.length;
}
