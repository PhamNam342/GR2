import { Global, Module } from '@nestjs/common';
import { MqttService } from './mqtt.service.js';

/** Một kết nối MQTT dùng chung cho cả API */
@Global()
@Module({
  providers: [MqttService],
  exports: [MqttService],
})
export class RealtimeModule {}
