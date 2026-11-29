import { Module } from '@nestjs/common';
import { BuildingsModule } from '../buildings/buildings.module';
import { CallsController } from './calls.controller';
import { CallsGateway } from './calls.gateway';
import { DevVisitorController } from './dev-visitor.controller';
import { IceServersService } from './ice-servers.service';
import { LeftMessagesController } from './left-messages.controller';
import { SocketAuthService } from './socket-auth.service';

/** Módulo 03 · Llamadas: señalización por Socket.IO (`/calls`), servidores ICE y mensajes dejados. */
@Module({
  imports: [BuildingsModule],
  controllers: [CallsController, DevVisitorController, LeftMessagesController],
  providers: [CallsGateway, SocketAuthService, IceServersService],
  exports: [CallsGateway],
})
export class CallsModule {}
