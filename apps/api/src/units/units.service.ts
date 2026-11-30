import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { exportFile, ExportFormat, formatDateTime } from '../common/export';
import { compareUnits, unitLabel } from '../common/unit-label';
import { PrismaService } from '../prisma/prisma.service';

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

    return units.map((u) => ({ ...u, label: unitLabel(u) })).sort(compareUnits);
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

  /** Reporte de todas las unidades (respeta la búsqueda): residentes, invitaciones y visitas de 30 días. */
  async export(buildingId: string, q: string | undefined, format: ExportFormat) {
    const units = await this.list(buildingId, q);
    const since = new Date(Date.now() - 30 * 86_400_000);
    const visits = await this.prisma.visit.groupBy({
      by: ['unitId'],
      where: { unitId: { in: units.map((u) => u.id) }, startedAt: { gte: since } },
      _count: true,
    });
    const visits30 = new Map(visits.map((v) => [v.unitId, v._count]));
    const people = (u: (typeof units)[number]) =>
      u.members
        .map((m) => `${m.user.name} <${m.user.email}>${m.role === 'CONVIVIENTE' ? ' (conviviente)' : ''}`)
        .join('\n');

    return exportFile(format, {
      title: 'Unidades y residentes',
      subtitle: q ? `Búsqueda: "${q}"` : undefined,
      fileName: `unidades-${new Date().toISOString().slice(0, 10)}`,
      rows: units,
      columns: [
        { header: 'Unidad', width: 8, value: (u) => u.label },
        { header: 'Piso', width: 6, value: (u) => u.floor },
        { header: 'Depto', width: 6, value: (u) => u.number },
        { header: 'Nombre en el listado', width: 16, value: (u) => u.displayName ?? u.alias },
        { header: 'Residentes', width: 6, value: (u) => u.members.length },
        { header: 'Detalle de residentes', width: 40, value: people },
        { header: 'Invitaciones pendientes', width: 26, value: (u) => u.invitations.map((i) => i.email).join('\n') },
        { header: 'Visitas 30 días', width: 8, value: (u) => visits30.get(u.id) ?? 0 },
        { header: 'No molestar', width: 10, value: (u) => (u.dndEnabled ? `${u.dndStart ?? '?'} a ${u.dndEnd ?? '?'}` : 'No') },
        { header: 'Alta', width: 14, value: (u) => formatDateTime(u.createdAt) },
      ],
    });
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
