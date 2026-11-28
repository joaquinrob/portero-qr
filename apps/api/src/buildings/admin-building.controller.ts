import { Body, Controller, Get, Patch } from '@nestjs/common';
import { Role } from '@prisma/client';
import { AuthUser, CurrentUser, Roles } from '../auth/decorators';
import { requireBuilding } from '../common/building-scope';
import { BuildingsService } from './buildings.service';
import { UpdateBuildingDto, UpdateLocationDto } from './dto';

@Roles(Role.BUILDING_ADMIN)
@Controller('admin/building')
export class AdminBuildingController {
  constructor(private readonly buildings: BuildingsService) {}

  @Get()
  get(@CurrentUser() user: AuthUser) {
    return this.buildings.getOverview(requireBuilding(user));
  }

  @Patch()
  update(@CurrentUser() user: AuthUser, @Body() dto: UpdateBuildingDto) {
    return this.buildings.update(requireBuilding(user), dto);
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
