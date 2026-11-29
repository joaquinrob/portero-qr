import { Body, Controller, NotFoundException, Post } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { IsString, IsUUID } from 'class-validator';
import { Public } from '../auth/decorators';
import { QrService } from '../buildings/qr.service';
import { unitLabel } from '../common/unit-label';
import { PrismaService } from '../prisma/prisma.service';

class DevVisitorTokenDto {
  @IsString()
  qrToken!: string;

  @IsUUID()
  deviceId!: string;
}

/**
 * SOLO DESARROLLO: entrega un visitorToken a partir del QR, sin validar ubicación.
 * Sirve para probar llamadas mientras no está `POST /public/validate` (Módulo 02).
 * En producción (NODE_ENV=production) responde 404.
 */
@Controller('dev')
export class DevVisitorController {
  constructor(
    private readonly qr: QrService,
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  @Public()
  @Post('visitor-token')
  async visitorToken(@Body() dto: DevVisitorTokenDto) {
    if (process.env.NODE_ENV === 'production') throw new NotFoundException();
    const building = await this.qr.verify(dto.qrToken);
    const visitorToken = await this.jwt.signAsync(
      { sub: dto.deviceId, kind: 'visitor', buildingId: building.id },
      { expiresIn: '15m' },
    );
    const units = await this.prisma.unit.findMany({
      where: { buildingId: building.id },
      orderBy: [{ floor: 'asc' }, { number: 'asc' }],
      select: { id: true, floor: true, number: true },
    });
    return {
      visitorToken,
      building: { id: building.id, name: building.name, address: building.address },
      units: units.map((u) => ({ id: u.id, label: unitLabel(u) })),
    };
  }
}
