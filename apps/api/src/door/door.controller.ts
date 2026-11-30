import { Body, Controller, Delete, Get, HttpCode, HttpException, Param, Patch, Post, Query } from '@nestjs/common';
import { Role } from '@prisma/client';
import { AuthUser, CurrentUser, Roles } from '../auth/decorators';
import { requireBuilding } from '../common/building-scope';
import { DoorError, DoorOpened, DoorService } from './door.service';
import { DoorsService } from './doors.service';
import { CreateDoorDto, ExportDoorsQuery, ListDoorsQuery, OpenDoorDto, UpdateDoorDto } from './dto';

const openResponse = ({ eventId, visitId, doorId, doorName, seconds, confirmed }: DoorOpened) => ({
  eventId,
  visitId,
  doorId,
  doorName,
  seconds,
  confirmed,
});

async function asHttp<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof DoorError) throw new HttpException(err.message, err.status);
    throw err;
  }
}

/** Residente: puertas que puede abrir y el botón "Abrir puerta". */
@Roles(Role.RESIDENT)
@Controller()
export class DoorController {
  constructor(
    private readonly door: DoorService,
    private readonly doors: DoorsService,
  ) {}

  /** Puertas activas del edificio (la principal primero). Vacío si el edificio no tiene cerradura. */
  @Get('doors')
  list(@CurrentUser() user: AuthUser) {
    return this.doors.forResident(requireBuilding(user));
  }

  /** Durante una llamada la web usa el evento `door:open` del socket. Sin `doorId` abre la principal. */
  @Post('door/open')
  @HttpCode(200)
  open(@CurrentUser() user: AuthUser, @Body() dto: OpenDoorDto) {
    return asHttp(async () => openResponse(await this.door.open(user.id, dto)));
  }
}

/**
 * Módulo 03 · Puertas (JM), administración del edificio. CRUD completo:
 * `GET /admin/doors?page=1&limit=10&sortBy=name&order=asc&q=&active=true`
 */
@Roles(Role.BUILDING_ADMIN)
@Controller('admin/doors')
export class AdminDoorsController {
  constructor(
    private readonly doors: DoorsService,
    private readonly door: DoorService,
  ) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() query: ListDoorsQuery) {
    return this.doors.list(requireBuilding(user), query);
  }

  /** Reporte con los mismos filtros del listado: `?format=xlsx|pdf|csv`. */
  @Get('export')
  export(@CurrentUser() user: AuthUser, @Query() query: ExportDoorsQuery) {
    return this.doors.export(requireBuilding(user), query, query.format);
  }

  @Get(':id')
  findOne(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.doors.findOne(requireBuilding(user), id);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateDoorDto) {
    return this.doors.create(requireBuilding(user), dto);
  }

  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpdateDoorDto) {
    return this.doors.update(requireBuilding(user), id, dto);
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.doors.remove(requireBuilding(user), id);
  }

  /** "Probar apertura": manda la orden a la cerradura (origen ADMIN). */
  @Post(':id/open')
  @HttpCode(200)
  testOpen(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return asHttp(async () => openResponse(await this.door.openAsAdmin(user.id, requireBuilding(user), id)));
  }
}
