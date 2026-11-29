import { Controller, ForbiddenException, Get, Req } from '@nestjs/common';
import { Role } from '@prisma/client';
import { AllowVisitor, AuthUser, AuthVisitor } from '../auth/decorators';
import { IceServersService } from './ice-servers.service';

@Controller('calls')
export class CallsController {
  constructor(private readonly ice: IceServersService) {}

  /** Residente o visitante. No usa @Roles porque el RolesGuard rechaza a los visitantes. */
  @Get('ice-servers')
  @AllowVisitor()
  iceServers(@Req() req: { user?: AuthUser; visitor?: AuthVisitor }) {
    if (req.visitor) return this.ice.forPeer(`v-${req.visitor.deviceId}`);
    if (req.user?.role !== Role.RESIDENT) throw new ForbiddenException('No tenés permiso para esta acción');
    return this.ice.forPeer(`u-${req.user.id}`);
  }
}
