import { registerAs } from '@nestjs/config';

export default registerAs('mqtt', () => ({
  url: process.env.MQTT_URL || 'mqtt://localhost:1883',
  wsUrl: process.env.MQTT_WS_URL || 'ws://localhost:8083/mqtt',
  username: process.env.MQTT_USERNAME || '',
  password: process.env.MQTT_PASSWORD || '',
}));
