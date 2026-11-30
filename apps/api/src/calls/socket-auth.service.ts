import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

/** Quién está del otro lado de un socket de `/calls`. Queda guardado en `socket.data.peer`. */
export type SocketPeer =
  | { kind: 'resident'; userId: string; name: string; buildingId: string; unitIds: string[] }
  | { kind: 'visitor'; deviceId: string; buildingId: string; location: VisitorLocation | null };

/** Ubicación con la que el visitante pasó `POST /public/validate`. */
export interface VisitorLocation {
  latitude: number;
  longitude: number;
  distanceMeters: number;
}

interface TokenPayload {
  sub: string;
  kind?: 'visitor';
  buildingId?: string | null;
  lat?: number;
  lng?: number;
  dist?: number;
}

/**
 * Autenticación de Socket.IO (CONTRATO.md §7). Mismas reglas que el guard HTTP:
 * - JWT de residente: se relee de la base (cuenta activa, edificio activo, unidades actuales).
 * - visitorToken: `{ sub: deviceId, kind: 'visitor', buildingId }`.
 * Otros perfiles no usan las llamadas.
 */
@Injectable()
export class SocketAuthService {
  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async authenticate(token: unknown): Promise<SocketPeer> {
    if (typeof token !== 'string' || !token) throw new Error('Tenés que iniciar sesión');

    let payload: TokenPayload;
    try {
      payload = await this.jwt.verifyAsync<TokenPayload>(token);
    } catch {
      throw new Error('La sesión venció, volvé a ingresar');
    }

    if (payload.kind === 'visitor') {
      if (!payload.buildingId) throw new Error('Acceso no permitido');
      const building = await this.prisma.building.findUnique({
        where: { id: payload.buildingId },
        select: { active: true },
      });
      if (!building?.active) throw new Error('El edificio no está disponible');
      const location =
        typeof payload.lat === 'number' && typeof payload.lng === 'number' && typeof payload.dist === 'number'
          ? { latitude: payload.lat, longitude: payload.lng, distanceMeters: payload.dist }
          : null;
      return { kind: 'visitor', deviceId: payload.sub, buildingId: payload.buildingId, location };
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        name: true,
        role: true,
        active: true,
        buildingId: true,
        building: { select: { active: true } },
        memberships: { select: { unitId: true } },
      },
    });
    if (!user || !user.active) throw new Error('La cuenta no está activa');
    if (user.role !== Role.RESIDENT || !user.buildingId) throw new Error('Solo los residentes reciben llamadas');
    if (!user.building?.active) throw new Error('El edificio está dado de baja en la plataforma');

    return {
      kind: 'resident',
      userId: user.id,
      name: user.name,
      buildingId: user.buildingId,
      unitIds: user.memberships.map((m) => m.unitId),
    };
  }
}
