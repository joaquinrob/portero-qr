import { ForbiddenException, Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Building } from '@prisma/client';
import { QrService } from '../buildings/qr.service';
import { distanceMeters } from '../common/geo';
import { displayTextOf } from '../common/unit-display';
import { compareUnits, unitLabel } from '../common/unit-label';
import { PrismaService } from '../prisma/prisma.service';
import { AccessPolicyService } from '../security/access-policy.service';
import { isDndActive } from '../security/dnd';
import { ValidateVisitorDto } from './dto';

/** Vigencia del visitorToken. */
export const VISITOR_TOKEN_TTL = '15m';

const QR_INVALID = { message: 'El código QR no es válido o fue reemplazado', reason: 'QR_INVALIDO' };

function publicBuilding(b: Building) {
  return { id: b.id, name: b.name, address: b.address, radiusMeters: b.radiusMeters };
}

/** Lo que ve y hace el visitante desde que escanea el QR. */
@Injectable()
export class PorteroService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly qr: QrService,
    private readonly jwt: JwtService,
    private readonly policy: AccessPolicyService,
  ) {}

  /** Datos del edificio para la bienvenida, antes de pedir la ubicación. */
  async building(token: string) {
    return { building: publicBuilding(await this.verifyQr(token)) };
  }

  /**
   * Paso 2 de la visita: verifica el token del cartel, el bloqueo del dispositivo, la distancia al
   * edificio y el límite de llamadas. Si todo está bien entrega el visitorToken.
   */
  async validate(dto: ValidateVisitorDto, userAgent: string | null) {
    const building = await this.verifyQr(dto.token);
    if (building.latitude === null || building.longitude === null) {
      throw new ServiceUnavailableException('El edificio todavía no configuró su ubicación. Avisale a la administración.');
    }

    await this.prisma.device.upsert({
      where: { id: dto.deviceId },
      update: { lastSeenAt: new Date(), userAgent },
      create: { id: dto.deviceId, userAgent },
    });

    const block = await this.policy.activeBlock(dto.deviceId, building.id);
    if (block) {
      throw this.policy.forbidden({
        reason: 'DISPOSITIVO_BLOQUEADO',
        message: 'Este dispositivo fue bloqueado por la administración del edificio por uso indebido.',
      });
    }

    const distance = Math.round(
      distanceMeters(
        { latitude: dto.latitude, longitude: dto.longitude },
        { latitude: building.latitude, longitude: building.longitude },
      ),
    );
    if (distance > building.radiusMeters) {
      throw new ForbiddenException({
        message: `Estás a ${distance} m del edificio. Para llamar tenés que estar a menos de ${building.radiusMeters} m de la entrada.`,
        reason: 'FUERA_DE_RADIO',
        distanceMeters: distance,
        radiusMeters: building.radiusMeters,
      });
    }

    const denial = await this.policy.checkDevice(dto.deviceId, building.id);
    if (denial) throw this.policy.forbidden(denial);

    // La ubicación validada viaja en el token para guardarla en cada visita (Visit.latitude/longitude/distanceMeters)
    const visitorToken = await this.jwt.signAsync(
      {
        sub: dto.deviceId,
        kind: 'visitor',
        buildingId: building.id,
        lat: dto.latitude,
        lng: dto.longitude,
        dist: distance,
      },
      { expiresIn: VISITOR_TOKEN_TTL },
    );
    return { visitorToken, building: { ...publicBuilding(building), distanceMeters: distance } };
  }

  /**
   * Listado de unidades para el visitante. La búsqueda solo mira lo que el visitante puede ver
   * (piso, departamento y el nombre o alias elegido), no los nombres reales ocultos.
   */
  async units(buildingId: string, q?: string) {
    const units = await this.prisma.unit.findMany({
      where: { buildingId },
      select: {
        id: true,
        floor: true,
        number: true,
        displayMode: true,
        displayName: true,
        alias: true,
        dndEnabled: true,
        dndStart: true,
        dndEnd: true,
        _count: { select: { members: true } },
      },
    });

    const term = normalize(q ?? '');
    const now = new Date();
    return units
      .sort(compareUnits)
      .map((u) => ({
        id: u.id,
        label: unitLabel(u),
        displayText: displayTextOf(u),
        dnd: isDndActive(u, now),
        hasResidents: u._count.members > 0,
      }))
      .filter((u) => !term || [u.label, u.displayText ?? ''].some((text) => normalize(text).includes(term)));
  }

  private async verifyQr(token: string) {
    try {
      return await this.qr.verify(token);
    } catch (err) {
      if (err instanceof UnauthorizedException) throw new ForbiddenException(QR_INVALID);
      throw err;
    }
  }
}

/** Minúsculas, sin tildes ni "°", para que "3b", "3° B" y "3 b" encuentren lo mismo. */
function normalize(text: string) {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ°]/g, '')
    .replace(/\s+/g, '')
    .toLowerCase();
}
