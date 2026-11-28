import { Module } from '@nestjs/common';
import { AdminBuildingController } from './admin-building.controller';
import { BuildingsService } from './buildings.service';
import { QrService } from './qr.service';

@Module({
  controllers: [AdminBuildingController],
  providers: [BuildingsService, QrService],
  // QrService lo importa el Módulo 02 para validar el token escaneado
  exports: [BuildingsService, QrService],
})
export class BuildingsModule {}
