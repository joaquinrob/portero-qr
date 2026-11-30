import { Module } from '@nestjs/common';
import { BuildingsModule } from '../buildings/buildings.module';
import { PorteroController } from './portero.controller';
import { PorteroService } from './portero.service';

/** Portero: validación del QR y la ubicación, y listado de unidades para el visitante. */
@Module({
  imports: [BuildingsModule],
  controllers: [PorteroController],
  providers: [PorteroService],
  exports: [PorteroService],
})
export class PorteroModule {}
