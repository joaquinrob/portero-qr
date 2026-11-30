import { Module } from '@nestjs/common';
import { MetricsService } from './metrics.service';
import { PlatformBuildingsService } from './platform-buildings.service';
import { PlatformUsersService } from './platform-users.service';
import { PlatformController } from './platform.controller';

@Module({
  controllers: [PlatformController],
  providers: [PlatformBuildingsService, PlatformUsersService, MetricsService],
})
export class PlatformModule {}
