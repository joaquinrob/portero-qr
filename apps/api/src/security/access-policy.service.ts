import { ForbiddenException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { isDndActive } from './dnd';

const HOUR_MS = 60 * 60 * 1000;

export type AccessDenialReason = 'DISPOSITIVO_BLOQUEADO' | 'LIMITE_DE_LLAMADAS' | 'NO_MOLESTAR';

export interface AccessDenial {
  reason: AccessDenialReason;
  message: string;
}

/** Bloqueos vigentes: sin levantar y sin vencer. */
export function activeBlockWhere(now = new Date()): Prisma.DeviceBlockWhereInput {
  return { liftedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] };
}

/**
 * Reglas anti-abuso del portero. Las usa `POST /public/validate`
 * y el gateway de llamadas en cada `call:start`, así un mismo visitorToken
 * no sirve para saltear el límite ni para llamar a una unidad en "no molestar".
 */
@Injectable()
export class AccessPolicyService {
  constructor(private readonly prisma: PrismaService) {}

  /** Bloqueo vigente del dispositivo en el edificio, o null. */
  activeBlock(deviceId: string, buildingId: string) {
    return this.prisma.deviceBlock.findFirst({
      where: { deviceId, buildingId, ...activeBlockWhere() },
      orderBy: { createdAt: 'desc' },
    });
  }

  /** Bloqueo y límite de llamadas por hora del dispositivo. */
  async checkDevice(deviceId: string, buildingId: string): Promise<AccessDenial | null> {
    const [block, building] = await Promise.all([
      this.activeBlock(deviceId, buildingId),
      this.prisma.building.findUniqueOrThrow({ where: { id: buildingId }, select: { callLimitPerHour: true } }),
    ]);
    if (block) {
      return {
        reason: 'DISPOSITIVO_BLOQUEADO',
        message: 'Este dispositivo fue bloqueado por la administración del edificio por uso indebido.',
      };
    }

    const since = new Date(Date.now() - HOUR_MS);
    const recent = await this.prisma.visit.findMany({
      where: { deviceId, buildingId, startedAt: { gte: since } },
      orderBy: { startedAt: 'asc' },
      select: { startedAt: true },
      take: building.callLimitPerHour,
    });
    if (recent.length >= building.callLimitPerHour) {
      const waitMin = Math.max(1, Math.ceil((recent[0].startedAt.getTime() + HOUR_MS - Date.now()) / 60_000));
      return {
        reason: 'LIMITE_DE_LLAMADAS',
        message: `Llegaste al límite de ${building.callLimitPerHour} llamadas por hora. Probá de nuevo en ${waitMin} min.`,
      };
    }
    return null;
  }

  /** Todo lo de `checkDevice` más el "no molestar" de la unidad llamada. */
  async checkCall(deviceId: string, buildingId: string, unitId: string): Promise<AccessDenial | null> {
    const denial = await this.checkDevice(deviceId, buildingId);
    if (denial) return denial;

    const unit = await this.prisma.unit.findFirst({
      where: { id: unitId, buildingId },
      select: { dndEnabled: true, dndStart: true, dndEnd: true },
    });
    if (unit && isDndActive(unit)) {
      return {
        reason: 'NO_MOLESTAR',
        message: 'La unidad no recibe llamadas en este horario. Podés dejarle un mensaje.',
      };
    }
    return null;
  }

  /** 403 con el motivo en `reason` para que la web muestre la explicación correcta. */
  forbidden(denial: AccessDenial) {
    return new ForbiddenException({ message: denial.message, reason: denial.reason });
  }
}
