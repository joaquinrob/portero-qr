import { Module } from '@nestjs/common';
import { DoorController } from './door.controller';
import { DoorService } from './door.service';
import { MqttService } from './mqtt.service';

/** Apertura remota de la puerta por MQTT (Módulo 03, CONTRATO.md §8). */
@Module({
  controllers: [DoorController],
  providers: [MqttService, DoorService],
  exports: [DoorService, MqttService],
})
export class DoorModule {}
