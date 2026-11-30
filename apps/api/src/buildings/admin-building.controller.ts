import { Body, Controller, Get, HttpCode, Patch, Post, Query } from '@nestjs/common';
import { Role } from '@prisma/client';
import { AuthUser, CurrentUser, Roles } from '../auth/decorators';
import { requireBuilding } from '../common/building-scope';
import { dailyCalls } from '../common/daily-calls';
import { PrismaService } from '../prisma/prisma.service';
import { BuildingsService } from './buildings.service';
import { CallsRangeDto, UpdateBuildingDto, UpdateLocationDto, UpdateLockDto } from './dto';
import { QrService } from './qr.service';

@Roles(Role.BUILDING_ADMIN)
@Controller('admin/building')
export class AdminBuildingController {
  constructor(
    private readonly buildings: BuildingsService,
    private readonly qrService: QrService,
    private readonly prisma: PrismaService,
  ) {}

  @Get()
  get(@CurrentUser() user: AuthUser) {
    return this.buildings.getOverview(requireBuilding(user));
  }

  /** Llamadas por día del edificio para el gráfico del inicio (`?days=7|30|90`). */
  @Get('calls')
  async calls(@CurrentUser() user: AuthUser, @Query() query: CallsRangeDto) {
    const to = new Date();
    const from = new Date(to.getTime() - query.days * 24 * 60 * 60 * 1000);
    const daily = await dailyCalls(this.prisma, from, to, requireBuilding(user));
    const sum = (k: 'total' | 'answered' | 'missed') => daily.reduce((acc, d) => acc + d[k], 0);
    return { days: query.days, totals: { total: sum('total'), answered: sum('answered'), missed: sum('missed') }, daily };
  }

  @Patch()
  update(@CurrentUser() user: AuthUser, @Body() dto: UpdateBuildingDto) {
    return this.buildings.update(requireBuilding(user), dto);
  }

  /** Cartel con el QR de la entrada. */
  @Get('qr')
  async qr(@CurrentUser() user: AuthUser) {
    const building = await this.prisma.building.findUniqueOrThrow({
      where: { id: requireBuilding(user) },
    });
    return this.qrService.poster(building);
  }

  /** Genera un QR nuevo y anula el anterior (por ejemplo, si el cartel fue fotografiado y se usa para molestar). */
  @Post('qr/regenerate')
  @HttpCode(200)
  regenerateQr(@CurrentUser() user: AuthUser) {
    return this.qrService.regenerate(requireBuilding(user));
  }

  /** Configuración de la cerradura eléctrica (apertura remota por MQTT). */
  @Patch('lock')
  updateLock(@CurrentUser() user: AuthUser, @Body() dto: UpdateLockDto) {
    return this.buildings.update(requireBuilding(user), {
      lockType: dto.lockType,
      lockOpenSeconds: dto.lockOpenSeconds,
      mqttTopic: dto.mqttTopic?.trim() || null,
    });
  }

  /** Ubicación del edificio y radio dentro del cual se permite llamar. */
  @Patch('location')
  updateLocation(@CurrentUser() user: AuthUser, @Body() dto: UpdateLocationDto) {
    return this.buildings.update(requireBuilding(user), {
      latitude: dto.latitude,
      longitude: dto.longitude,
      radiusMeters: dto.radiusMeters,
    });
  }
}
