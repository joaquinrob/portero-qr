import { Module } from '@nestjs/common';
import { AdminDoorsController, DoorController } from './door.controller';
import { DoorService } from './door.service';
import { DoorsService } from './doors.service';
import { MqttService } from './mqtt.service';

/** Apertura remota por MQTT y CRUD de puertas (Módulo 03, CONTRATO.md §8). */
@Module({
  controllers: [DoorController, AdminDoorsController],
  providers: [MqttService, DoorService, DoorsService],
  exports: [DoorService, MqttService],
})
export class DoorModule {}
