import { Body, Controller, Delete, ForbiddenException, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { Role } from '@prisma/client';
import { AllowVisitor, AuthUser, AuthVisitor, CurrentUser, CurrentVisitor, Roles } from '../auth/decorators';
import { CreateGuestPassDto, ExportGuestPassesQuery, ListGuestPassesQuery, UpdateGuestPassDto } from './dto';
import { GuestPassesService } from './guest-passes.service';

/**
 * Módulo 05 · Invitados (perfil residente). CRUD completo:
 * `GET /me/guest-passes?page=1&limit=10&sortBy=validFrom&order=desc&q=&status=`
 */
@Roles(Role.RESIDENT)
@Controller('me/guest-passes')
export class GuestPassesController {
  constructor(private readonly passes: GuestPassesService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() query: ListGuestPassesQuery) {
    return this.passes.list(user.id, query);
  }

  /** Reporte con los mismos filtros del listado: `?format=xlsx|pdf`. */
  @Get('export')
  export(@CurrentUser() user: AuthUser, @Query() query: ExportGuestPassesQuery) {
    return this.passes.export(user.id, query, query.format);
  }

  @Get(':id')
  findOne(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.passes.findOne(user.id, id);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateGuestPassDto) {
    return this.passes.create(user.id, dto);
  }

  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpdateGuestPassDto) {
    return this.passes.update(user.id, id, dto);
  }

  @Delete(':id')
  revoke(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.passes.revoke(user.id, id);
  }
}

/** El invitado usa su código desde el portero, ya validado por QR y ubicación. */
@Controller('public/guest-passes')
export class PublicGuestPassesController {
  constructor(private readonly passes: GuestPassesService) {}

  @AllowVisitor()
  @Get(':code')
  preview(@CurrentVisitor() visitor: AuthVisitor | undefined, @Param('code') code: string) {
    return this.passes.preview(this.requireVisitor(visitor).buildingId, code);
  }

  @AllowVisitor()
  @Post(':code/use')
  @HttpCode(200)
  use(@CurrentVisitor() visitor: AuthVisitor | undefined, @Param('code') code: string) {
    return this.passes.use(this.requireVisitor(visitor).buildingId, code);
  }

  private requireVisitor(visitor: AuthVisitor | undefined) {
    if (!visitor) throw new ForbiddenException('Escaneá el QR del edificio para usar tu pase');
    return visitor;
  }
}
