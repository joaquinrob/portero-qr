import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { Role } from '@prisma/client';
import { AuthUser, CurrentUser, Roles } from '../auth/decorators';
import { requireBuilding } from '../common/building-scope';
import { InvitationsService } from '../invitations/invitations.service';
import { BulkUnitsDto, CreateUnitDto, ExportUnitsQuery, InviteResidentDto, UnitsQuery, UpdateUnitDto } from './dto';
import { UnitsService } from './units.service';

@Roles(Role.BUILDING_ADMIN)
@Controller('admin')
export class UnitsController {
  constructor(
    private readonly units: UnitsService,
    private readonly invitations: InvitationsService,
  ) {}

  // ───────────── Unidades ─────────────

  @Get('units')
  list(@CurrentUser() user: AuthUser, @Query() query: UnitsQuery) {
    return this.units.listPage(requireBuilding(user), query);
  }

  // Antes de units/:id para que "export" no se tome como un id
  @Get('units/export')
  export(@CurrentUser() user: AuthUser, @Query() query: ExportUnitsQuery) {
    return this.units.export(requireBuilding(user), query.q, query.format);
  }

  @Get('units/:id')
  detail(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.units.detail(requireBuilding(user), id);
  }

  @Post('units')
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateUnitDto) {
    return this.units.create(requireBuilding(user), dto.floor, dto.number);
  }

  @Post('units/bulk')
  bulk(@CurrentUser() user: AuthUser, @Body() dto: BulkUnitsDto) {
    return this.units.bulkCreate(requireBuilding(user), dto.floors, dto.numbers);
  }

  @Patch('units/:id')
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpdateUnitDto) {
    return this.units.update(requireBuilding(user), id, dto);
  }

  @Delete('units/:id')
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.units.remove(requireBuilding(user), id);
  }

  // ───────────── Residentes ─────────────

  @Post('units/:id/invitations')
  async invite(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: InviteResidentDto) {
    const buildingId = requireBuilding(user);
    await this.units.findOwned(buildingId, id);
    return this.invitations.create({
      buildingId,
      unitId: id,
      email: dto.email,
      name: dto.name,
      role: Role.RESIDENT,
      memberRole: dto.memberRole,
      invitedById: user.id,
    });
  }

  @Delete('units/:id/members/:userId')
  removeMember(@CurrentUser() user: AuthUser, @Param('id') id: string, @Param('userId') userId: string) {
    return this.units.removeMember(requireBuilding(user), id, userId);
  }

  // ───────────── Invitaciones pendientes ─────────────

  @Get('invitations')
  pending(@CurrentUser() user: AuthUser) {
    return this.invitations.listPending(requireBuilding(user));
  }

  @Post('invitations/:id/resend')
  resend(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.invitations.resend(id, requireBuilding(user));
  }

  @Delete('invitations/:id')
  revoke(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.invitations.revoke(id, requireBuilding(user));
  }
}
