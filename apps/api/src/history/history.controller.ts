import { Controller, Get, Param, Patch, Query } from '@nestjs/common';
import { Role } from '@prisma/client';
import { AuthUser, CurrentUser, Roles } from '../auth/decorators';
import { requireBuilding } from '../common/building-scope';
import { ExportVisitsQuery, ListMessagesQuery, ListVisitsQuery } from './dto';
import { HistoryService } from './history.service';

/** Historial del residente. */
@Roles(Role.RESIDENT)
@Controller('me')
export class ResidentHistoryController {
  constructor(private readonly history: HistoryService) {}

  /** `?status=MISSED` para las llamadas perdidas. */
  @Get('visits')
  visits(@CurrentUser() user: AuthUser, @Query() query: ListVisitsQuery) {
    return this.history.residentVisits(user.id, query);
  }

  @Get('messages')
  messages(@CurrentUser() user: AuthUser, @Query() query: ListMessagesQuery) {
    return this.history.residentMessages(user.id, query);
  }

  @Patch('messages/:id/read')
  markRead(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.history.markRead(user.id, id);
  }
}

/** Registro de visitas del edificio para la administración. */
@Roles(Role.BUILDING_ADMIN)
@Controller('admin/visits')
export class AdminHistoryController {
  constructor(private readonly history: HistoryService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() query: ListVisitsQuery) {
    return this.history.adminVisits(requireBuilding(user), query);
  }

  /** Reporte con los mismos filtros del listado: `?format=xlsx|pdf`. */
  @Get('export')
  export(@CurrentUser() user: AuthUser, @Query() query: ExportVisitsQuery) {
    return this.history.adminExport(requireBuilding(user), query, query.format);
  }

  @Get(':id')
  detail(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.history.adminVisit(requireBuilding(user), id);
  }
}
