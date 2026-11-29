import { Module } from '@nestjs/common';
import { UnitsModule } from '../units/units.module';
import { MyUnitController } from './my-unit.controller';
import { MyUnitService } from './my-unit.service';

/** Mi unidad (perfil residente). */
@Module({
  imports: [UnitsModule],
  controllers: [MyUnitController],
  providers: [MyUnitService],
})
export class MeModule {}
