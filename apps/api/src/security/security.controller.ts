import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { Role } from '@prisma/client';
import { AuthUser, CurrentUser, Roles } from '../auth/decorators';
import { BuildingsService } from '../buildings/buildings.service';
import { requireBuilding } from '../common/building-scope';
import { DeviceBlocksService } from './device-blocks.service';
import { BlockDeviceDto, CreateReportDto, ListBlocksQuery, ListReportsQuery, UpdateLimitsDto, UpdateReportDto } from './dto';
import { ReportsService } from './reports.service';

/** Seguridad del lado de la administración del edificio. */
@Roles(Role.BUILDING_ADMIN)
@Controller('admin')
export class AdminSecurityController {
  constructor(
    private readonly blocks: DeviceBlocksService,
    private readonly buildings: BuildingsService,
  ) {}

  @Get('devices/blocked')
  blocked(@CurrentUser() user: AuthUser) {
    return this.blocks.listForBuilding(requireBuilding(user));
  }

  @Post('devices/:deviceId/block')
  block(@CurrentUser() user: AuthUser, @Param('deviceId') deviceId: string, @Body() dto: BlockDeviceDto) {
    return this.blocks.block(requireBuilding(user), deviceId, dto, user.id);
  }

  @Delete('devices/:deviceId/block')
  unblock(@CurrentUser() user: AuthUser, @Param('deviceId') deviceId: string) {
    return this.blocks.unblock(requireBuilding(user), deviceId);
  }

  /** Cuántas llamadas por hora puede hacer un mismo dispositivo. */
  @Patch('building/limits')
  limits(@CurrentUser() user: AuthUser, @Body() dto: UpdateLimitsDto) {
    return this.buildings.update(requireBuilding(user), { callLimitPerHour: dto.callLimitPerHour });
  }
}

/** El residente reporta una visita abusiva desde su historial. */
@Roles(Role.RESIDENT)
@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateReportDto) {
    return this.reports.create(user.id, dto.visitId, dto.reason);
  }
}

/** Revisión de reportes y bloqueos de toda la plataforma. */
@Roles(Role.SYSTEM_ADMIN)
@Controller('platform')
export class PlatformSecurityController {
  constructor(
    private readonly reports: ReportsService,
    private readonly blocks: DeviceBlocksService,
  ) {}

  @Get('reports')
  list(@Query() query: ListReportsQuery) {
    return this.reports.list(query);
  }

  @Patch('reports/:id')
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpdateReportDto) {
    return this.reports.updateStatus(id, dto.status, user.id);
  }

  @Get('devices/blocked')
  blocked(@Query() query: ListBlocksQuery) {
    return this.blocks.listAll(query);
  }
}
