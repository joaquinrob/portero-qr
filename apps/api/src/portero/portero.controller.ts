import { Body, Controller, ForbiddenException, Get, Headers, HttpCode, Param, Post, Query } from '@nestjs/common';
import { AllowVisitor, AuthVisitor, CurrentVisitor, Public } from '../auth/decorators';
import { PublicUnitsQuery, ValidateVisitorDto } from './dto';
import { PorteroService } from './portero.service';

/** Rutas del visitante: sin cuenta, con el QR y después con el visitorToken. */
@Controller('public')
export class PorteroController {
  constructor(private readonly portero: PorteroService) {}

  @Public()
  @Get('qr/:token')
  building(@Param('token') token: string) {
    return this.portero.building(token);
  }

  @Public()
  @Post('validate')
  @HttpCode(200)
  validate(@Body() dto: ValidateVisitorDto, @Headers('user-agent') userAgent?: string) {
    return this.portero.validate(dto, userAgent?.slice(0, 300) ?? null);
  }

  @AllowVisitor()
  @Get('units')
  units(@CurrentVisitor() visitor: AuthVisitor | undefined, @Query() query: PublicUnitsQuery) {
    if (!visitor) throw new ForbiddenException('Escaneá el QR del edificio para ver las unidades');
    return this.portero.units(visitor.buildingId, query.q);
  }
}
