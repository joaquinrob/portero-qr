import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { unitLabel } from '../common/unit-label';
import { PrismaService } from '../prisma/prisma.service';

/** Orden natural de pisos: PB primero, después numérico. */
function floorRank(floor: string) {
  if (floor === 'PB') return -1;
  const n = Number(floor);
  return Number.isNaN(n) ? 1000 : n;
}

@Injectable()
export class UnitsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(buildingId: string, q?: string) {
    const term = q?.trim();
    const where: Prisma.UnitWhereInput = { buildingId };
    if (term) {
      where.OR = [
        { floor: { contains: term, mode: 'insensitive' } },
        { number: { contains: term, mode: 'insensitive' } },
        { displayName: { contains: term, mode: 'insensitive' } },
        { alias: { contains: term, mode: 'insensitive' } },
        { members: { some: { user: { name: { contains: term, mode: 'insensitive' } } } } },
        { members: { some: { user: { email: { contains: term, mode: 'insensitive' } } } } },
      ];
    }

    const units = await this.prisma.unit.findMany({
      where,
      include: {
        members: {
          orderBy: { createdAt: 'asc' },
          select: {
            role: true,
            user: { select: { id: true, name: true, email: true, active: true, lastLoginAt: true } },
          },
        },
        invitations: {
          where: { acceptedAt: null, revokedAt: null },
          select: { id: true, email: true, name: true, memberRole: true, expiresAt: true, createdAt: true },
        },
      },
    });

    return units
      .map((u) => ({ ...u, label: unitLabel(u) }))
      .sort((a, b) => floorRank(a.floor) - floorRank(b.floor) || a.number.localeCompare(b.number, 'es'));
  }

  async create(buildingId: string, floor: string, number: string) {
    try {
      const unit = await this.prisma.unit.create({ data: { buildingId, floor, number } });
      return { ...unit, label: unitLabel(unit) };
    } catch (e) {
      throw this.mapUnique(e, floor, number);
    }
  }

  /** Crea todas las combinaciones piso × departamento que todavía no existen. */
  async bulkCreate(buildingId: string, floors: string[], numbers: string[]) {
    const norm = (xs: string[]) => [...new Set(xs.map((x) => x.trim().toUpperCase()).filter(Boolean))];
    const data = norm(floors).flatMap((floor) => norm(numbers).map((number) => ({ buildingId, floor, number })));
    const { count } = await this.prisma.unit.createMany({ data, skipDuplicates: true });
    return { created: count, skipped: data.length - count };
  }

  async update(buildingId: string, id: string, data: { floor?: string; number?: string }) {
    await this.findOwned(buildingId, id);
    try {
      const unit = await this.prisma.unit.update({ where: { id }, data });
      return { ...unit, label: unitLabel(unit) };
    } catch (e) {
      throw this.mapUnique(e, data.floor, data.number);
    }
  }

  /** Borra la unidad. Los residentes que se quedan sin ninguna unidad pierden el acceso. */
  async remove(buildingId: string, id: string) {
    await this.findOwned(buildingId, id);
    await this.prisma.$transaction(async (tx) => {
      const members = await tx.unitMember.findMany({ where: { unitId: id }, select: { userId: true } });
      await tx.unit.delete({ where: { id } });
      const userIds = members.map((m) => m.userId);
      await tx.user.updateMany({
        where: { id: { in: userIds }, memberships: { none: {} } },
        data: { active: false },
      });
      await tx.pushSubscription.deleteMany({ where: { userId: { in: userIds }, user: { active: false } } });
    });
    return { ok: true };
  }

  /** Quita a un residente de la unidad. Si no le queda ninguna unidad, se desactiva la cuenta. */
  async removeMember(buildingId: string, unitId: string, userId: string) {
    await this.findOwned(buildingId, unitId);
    const member = await this.prisma.unitMember.findUnique({
      where: { unitId_userId: { unitId, userId } },
    });
    if (!member) throw new NotFoundException('Esa persona no es residente de la unidad');

    await this.prisma.$transaction(async (tx) => {
      await tx.unitMember.delete({ where: { id: member.id } });
      const remaining = await tx.unitMember.count({ where: { userId } });
      if (remaining === 0) {
        await tx.user.update({ where: { id: userId }, data: { active: false } });
        await tx.pushSubscription.deleteMany({ where: { userId } });
      }
    });
    return { ok: true };
  }

  async findOwned(buildingId: string, id: string) {
    const unit = await this.prisma.unit.findFirst({ where: { id, buildingId } });
    if (!unit) throw new NotFoundException('La unidad no existe');
    return unit;
  }

  /**
   * Listado paginado (mismo formato que el resto: { items, total, page, pageSize }).
   * Se pagina después del orden natural de pisos, que no se puede hacer en SQL.
   */
  async listPage(buildingId: string, query: { q?: string; page: number; limit: number }) {
    const all = await this.list(buildingId, query.q);
    const start = (query.page - 1) * query.limit;
    return { items: all.slice(start, start + query.limit), total: all.length, page: query.page, pageSize: query.limit };
  }

  /** Ficha de la unidad: residentes, invitaciones pendientes y sus últimas visitas. */
  async detail(buildingId: string, id: string) {
    await this.findOwned(buildingId, id);
    const since = new Date(Date.now() - 30 * 86_400_000);

    const [unit, recentVisits, last30, totalVisits] = await Promise.all([
      this.prisma.unit.findUniqueOrThrow({
        where: { id },
        include: {
          members: {
            orderBy: { createdAt: 'asc' },
            select: {
              role: true,
              createdAt: true,
              user: { select: { id: true, name: true, email: true, active: true, lastLoginAt: true } },
            },
          },
          invitations: {
            where: { acceptedAt: null, revokedAt: null },
            orderBy: { createdAt: 'desc' },
            select: { id: true, email: true, name: true, memberRole: true, expiresAt: true, createdAt: true },
          },
        },
      }),
      this.prisma.visit.findMany({
        where: { unitId: id },
        orderBy: { startedAt: 'desc' },
        take: 10,
        select: { id: true, type: true, status: true, startedAt: true, answeredAt: true, endedAt: true, doorOpened: true },
      }),
      this.prisma.visit.groupBy({ by: ['status'], where: { unitId: id, startedAt: { gte: since } }, _count: true }),
      this.prisma.visit.count({ where: { unitId: id } }),
    ]);

    const byStatus = Object.fromEntries(last30.map((r) => [r.status, r._count]));
    return {
      ...unit,
      label: unitLabel(unit),
      stats: {
        totalVisits,
        last30Days: {
          total: last30.reduce((acc, r) => acc + r._count, 0),
          answered: byStatus.ANSWERED ?? 0,
          missed: byStatus.MISSED ?? 0,
        },
      },
      recentVisits,
    };
  }

  private mapUnique(e: unknown, floor?: string, number?: string) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      const label = floor && number ? ` ${unitLabel({ floor, number })}` : '';
      return new ConflictException(`La unidad${label} ya existe`);
    }
    return e;
  }
}
