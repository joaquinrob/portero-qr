import { Module } from '@nestjs/common';
import { PlatformBuildingsService } from './platform-buildings.service';
import { PlatformController } from './platform.controller';

@Module({
  controllers: [PlatformController],
  providers: [PlatformBuildingsService],
})
export class PlatformModule {}
