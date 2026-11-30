import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { Role } from '@prisma/client';
import { AuthUser, CurrentUser, Roles } from '../auth/decorators';
import { InviteHousemateDto, UnitScopeQuery, UpdateMyUnitDto } from './dto';
import { MyUnitService } from './my-unit.service';

/** `?unitId=` solo hace falta si el residente vive en más de una unidad. */
@Roles(Role.RESIDENT)
@Controller('me/unit')
export class MyUnitController {
  constructor(private readonly myUnit: MyUnitService) {}

  @Get()
  get(@CurrentUser() user: AuthUser, @Query() scope: UnitScopeQuery) {
    return this.myUnit.get(user.id, scope.unitId);
  }

  @Patch()
  update(@CurrentUser() user: AuthUser, @Query() scope: UnitScopeQuery, @Body() dto: UpdateMyUnitDto) {
    return this.myUnit.update(user.id, scope.unitId, dto);
  }

  @Get('members')
  members(@CurrentUser() user: AuthUser, @Query() scope: UnitScopeQuery) {
    return this.myUnit.members(user.id, scope.unitId);
  }

  @Post('members')
  invite(@CurrentUser() user: AuthUser, @Query() scope: UnitScopeQuery, @Body() dto: InviteHousemateDto) {
    return this.myUnit.invite(user.id, scope.unitId, dto);
  }

  @Delete('members/:userId')
  remove(@CurrentUser() user: AuthUser, @Query() scope: UnitScopeQuery, @Param('userId') userId: string) {
    return this.myUnit.removeMember(user.id, scope.unitId, userId);
  }

  @Delete('invitations/:id')
  revokeInvitation(@CurrentUser() user: AuthUser, @Query() scope: UnitScopeQuery, @Param('id') id: string) {
    return this.myUnit.revokeInvitation(user.id, scope.unitId, id);
  }
}
