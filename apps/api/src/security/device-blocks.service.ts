import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { pageArgs, paginated } from '../common/pagination';
import { PrismaService } from '../prisma/prisma.service';
import { activeBlockWhere } from './access-policy.service';
import { ListBlocksQuery } from './dto';

const BLOCK_INCLUDE = {
  device: { select: { id: true, userAgent: true, lastSeenAt: true } },
  createdBy: { select: { name: true } },
  building: { select: { id: true, name: true } },
} satisfies Prisma.DeviceBlockInclude;

/** Bloqueo de dispositivos que hacen un uso abusivo del portero. */
@Injectable()
export class DeviceBlocksService {
  constructor(private readonly prisma: PrismaService) {}

  /** Bloqueos vigentes del edificio, con cuántas veces llamó cada dispositivo. */
  async listForBuilding(buildingId: string) {
    const blocks = await this.prisma.deviceBlock.findMany({
      where: { buildingId, ...activeBlockWhere() },
      include: BLOCK_INCLUDE,
      orderBy: { createdAt: 'desc' },
    });
    const counts = await this.prisma.visit.groupBy({
      by: ['deviceId'],
      where: { buildingId, deviceId: { in: blocks.map((b) => b.deviceId) } },
      _count: { _all: true },
    });
    const visitsOf = new Map(counts.map((c) => [c.deviceId, c._count._all]));
    return blocks.map((b) => ({ ...b, visits: visitsOf.get(b.deviceId) ?? 0 }));
  }

  /** Bloqueos vigentes de toda la plataforma (administrador del sistema). */
  async listAll(query: ListBlocksQuery) {
    const where: Prisma.DeviceBlockWhereInput = {
      ...activeBlockWhere(),
      ...(query.buildingId ? { buildingId: query.buildingId } : {}),
      ...(query.q
        ? {
            OR: [
              { reason: { contains: query.q, mode: 'insensitive' } },
              { deviceId: { contains: query.q, mode: 'insensitive' } },
              { building: { name: { contains: query.q, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.deviceBlock.findMany({
        where,
        include: BLOCK_INCLUDE,
        orderBy: { [query.sortBy]: query.order },
        ...pageArgs(query),
      }),
      this.prisma.deviceBlock.count({ where }),
    ]);
    return paginated(items, total, query);
  }

  /** Bloquea un dispositivo que llamó al edificio. Si ya estaba bloqueado, actualiza motivo y vencimiento. */
  async block(buildingId: string, deviceId: string, input: { reason: string; expiresAt?: string }, userId: string) {
    const expiresAt = input.expiresAt ? new Date(input.expiresAt) : null;
    if (expiresAt && expiresAt <= new Date()) {
      throw new BadRequestException('La fecha de vencimiento tiene que ser futura');
    }
    const visited = await this.prisma.visit.findFirst({ where: { deviceId, buildingId }, select: { id: true } });
    if (!visited) throw new NotFoundException('Ese dispositivo no registra llamadas en el edificio');

    const current = await this.prisma.deviceBlock.findFirst({ where: { deviceId, buildingId, ...activeBlockWhere() } });
    if (current) {
      return this.prisma.deviceBlock.update({
        where: { id: current.id },
        data: { reason: input.reason, expiresAt, createdById: userId },
        include: BLOCK_INCLUDE,
      });
    }
    return this.prisma.deviceBlock.create({
      data: { deviceId, buildingId, reason: input.reason, expiresAt, createdById: userId },
      include: BLOCK_INCLUDE,
    });
  }

  async unblock(buildingId: string, deviceId: string) {
    const { count } = await this.prisma.deviceBlock.updateMany({
      where: { deviceId, buildingId, ...activeBlockWhere() },
      data: { liftedAt: new Date() },
    });
    if (!count) throw new NotFoundException('El dispositivo no está bloqueado');
    return { ok: true };
  }
}
