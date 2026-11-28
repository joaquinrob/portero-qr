import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { Role } from '@prisma/client';
import { AuthUser, CurrentUser, Roles } from '../auth/decorators';
import { InvitationsService } from '../invitations/invitations.service';
import {
  CreateBuildingDto,
  InviteAdminDto,
  ListUsersQuery,
  MetricsQuery,
  UpdatePlatformBuildingDto,
  UpdateUserDto,
} from './dto';
import { MetricsService } from './metrics.service';
import { PlatformBuildingsService } from './platform-buildings.service';
import { PlatformUsersService } from './platform-users.service';

@Roles(Role.SYSTEM_ADMIN)
@Controller('platform')
export class PlatformController {
  constructor(
    private readonly buildings: PlatformBuildingsService,
    private readonly usersService: PlatformUsersService,
    private readonly metrics: MetricsService,
    private readonly invitations: InvitationsService,
  ) {}

  @Get('buildings')
  list(@Query('q') q?: string) {
    return this.buildings.list(q);
  }

  @Post('buildings')
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateBuildingDto) {
    return this.buildings.create(dto.name, dto.address, dto.adminEmail, dto.adminName, user.id);
  }

  @Get('buildings/:id')
  detail(@Param('id') id: string) {
    return this.buildings.detail(id);
  }

  @Patch('buildings/:id')
  update(@Param('id') id: string, @Body() dto: UpdatePlatformBuildingDto) {
    return this.buildings.update(id, dto);
  }

  @Post('buildings/:id/admins')
  inviteAdmin(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: InviteAdminDto) {
    return this.buildings.inviteAdmin(id, dto.email, dto.name, user.id);
  }

  // ───────────── Usuarios y perfiles ─────────────

  @Get('users')
  listUsers(@Query() query: ListUsersQuery) {
    return this.usersService.list(query);
  }

  @Patch('users/:id')
  updateUser(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpdateUserDto) {
    return this.usersService.update(user.id, id, dto);
  }

  // ───────────── Métricas ─────────────

  @Get('metrics')
  metricsOf(@Query() query: MetricsQuery) {
    return this.metrics.get(query.from, query.to);
  }

  // ───────────── Invitaciones de administración ─────────────

  @Post('invitations/:id/resend')
  resend(@Param('id') id: string) {
    return this.invitations.resend(id);
  }

  @Delete('invitations/:id')
  revoke(@Param('id') id: string) {
    return this.invitations.revoke(id);
  }
}
