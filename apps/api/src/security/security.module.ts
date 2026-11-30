import { Global, Module } from '@nestjs/common';
import { BuildingsModule } from '../buildings/buildings.module';
import { AccessPolicyService } from './access-policy.service';
import { DeviceBlocksService } from './device-blocks.service';
import { ReportsService } from './reports.service';
import { AdminSecurityController, PlatformSecurityController, ReportsController } from './security.controller';

/**
 * Bloqueo de dispositivos, límite de llamadas y reportes de abuso.
 * Global para que el portero y las llamadas usen `AccessPolicyService`.
 */
@Global()
@Module({
  imports: [BuildingsModule],
  controllers: [AdminSecurityController, ReportsController, PlatformSecurityController],
  providers: [AccessPolicyService, DeviceBlocksService, ReportsService],
  exports: [AccessPolicyService],
})
export class SecurityModule {}
