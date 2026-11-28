import { Module } from '@nestjs/common';
import { AdminBuildingController } from './admin-building.controller';
import { BuildingsService } from './buildings.service';

@Module({
  controllers: [AdminBuildingController],
  providers: [BuildingsService],
  exports: [BuildingsService],
})
export class BuildingsModule {}
