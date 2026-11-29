import mqtt, { type MqttClient } from 'mqtt';
import { useEffect, useRef, useState } from 'react';

/**
 * MQTT qua WebSocket cho Admin Web (chỉ nghe – lệnh điểm danh do app Guide gửi).
 * URL: VITE_MQTT_WS_URL, mặc định cùng host `/mqtt` (Vite proxy khi dev, Nginx khi triển khai → EMQX :8083).
 */
function wsUrl(): string {
  const fromEnv = import.meta.env.VITE_MQTT_WS_URL as string | undefined;
  if (fromEnv) return fromEnv;
  const { protocol, host } = window.location;
  return `${protocol === 'https:' ? 'wss' : 'ws'}://${host}/mqtt`;
}

let shared: MqttClient | null = null;
let users = 0;

function acquire(): MqttClient {
  users += 1;
  shared ??= mqtt.connect(wsUrl(), {
    protocolVersion: 5,
    clientId: `admin-web-${Math.random().toString(36).slice(2, 10)}`,
    reconnectPeriod: 3000,
    connectTimeout: 8000,
    clean: true,
  });
  return shared;
}

function release(): void {
  users -= 1;
  if (users <= 0 && shared) {
    shared.end(true);
    shared = null;
    users = 0;
  }
}

export type RealtimeState = 'connecting' | 'online' | 'offline';

/**
 * Đăng ký các topic (có thể dùng + và #) và nhận tin JSON.
 * Trả trạng thái kết nối để hiển thị "Trực tiếp" / "Mất kết nối".
 */
export function useMqtt(
  filters: string[],
  onMessage: (topic: string, body: unknown) => void,
): RealtimeState {
  const [state, setState] = useState<RealtimeState>('connecting');
  const handler = useRef(onMessage);
  useEffect(() => {
    handler.current = onMessage;
  });
  const key = filters.join('|');

  useEffect(() => {
    if (!key) return undefined;
    const topics = key.split('|');
    const client = acquire();
    const subscribe = () => {
      setState('online');
      client.subscribe(topics, { qos: 1 });
    };
    const onClose = () => setState('offline');
    const onMsg = (topic: string, payload: Uint8Array) => {
      if (!topics.some(f => matches(f, topic))) return;
      try {
        handler.current(topic, JSON.parse(new TextDecoder().decode(payload)));
      } catch {
        // bỏ qua tin không phải JSON
      }
    };
    if (client.connected) subscribe();
    client.on('connect', subscribe);
    client.on('close', onClose);
    client.on('offline', onClose);
    client.on('message', onMsg);
    return () => {
      client.unsubscribe(topics);
      client.off('connect', subscribe);
      client.off('close', onClose);
      client.off('offline', onClose);
      client.off('message', onMsg);
      release();
    };
  }, [key]);

  return state;
}

export function matches(filter: string, topic: string): boolean {
  const f = filter.split('/');
  const t = topic.split('/');
  for (let i = 0; i < f.length; i += 1) {
    if (f[i] === '#') return true;
    if (i >= t.length || (f[i] !== '+' && f[i] !== t[i])) return false;
  }
  return f.length === t.length;
}
