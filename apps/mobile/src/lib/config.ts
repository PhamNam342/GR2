import Constants from 'expo-constants';

/**
 * Địa chỉ API và MQTT.
 * - Đặt EXPO_PUBLIC_API_URL / EXPO_PUBLIC_MQTT_WS_URL trong apps/mobile/.env khi cần.
 * - Mặc định lấy IP máy đang chạy `expo start` (điện thoại cùng Wi-Fi với máy tính):
 *   API :3000, MQTT WebSocket :8083/mqtt.
 */
function devHost(): string {
  const hostUri =
    Constants.expoConfig?.hostUri ??
    (Constants as unknown as { manifest2?: { extra?: { expoGo?: { debuggerHost?: string } } } })
      .manifest2?.extra?.expoGo?.debuggerHost;
  return hostUri?.split(':')[0] ?? 'localhost';
}

export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? `http://${devHost()}:3000`).replace(
  /\/$/,
  '',
);

export const MQTT_WS_URL = process.env.EXPO_PUBLIC_MQTT_WS_URL ?? `ws://${devHost()}:8083/mqtt`;
