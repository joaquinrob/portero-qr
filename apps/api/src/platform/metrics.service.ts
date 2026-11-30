import { BadRequestException, Injectable } from '@nestjs/common';
import { Role, VisitStatus } from '@prisma/client';
import { dailyCalls } from '../common/daily-calls';
import { PrismaService } from '../prisma/prisma.service';

const DAY = 24 * 60 * 60 * 1000;
@Injectable()
export class MetricsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Métricas de uso de la plataforma en un rango (por defecto, últimos 30 días). */
  async get(fromIso?: string, toIso?: string) {
    const to = toIso ? new Date(toIso) : new Date();
    const from = fromIso ? new Date(fromIso) : new Date(to.getTime() - 30 * DAY);
    if (from > to) throw new BadRequestException('La fecha "desde" es posterior a "hasta"');
    if (to.getTime() - from.getTime() > 366 * DAY) throw new BadRequestException('El rango máximo es de un año');

    const range = { gte: from, lte: to };

    const [buildings, usersByRole, byStatus, byBuildingStatus, doorOpens, doorByBuilding, openReports, activeBlocks, daily] =
      await Promise.all([
        this.prisma.building.findMany({ select: { id: true, name: true, active: true } }),
        this.prisma.user.groupBy({ by: ['role'], where: { active: true }, _count: true }),
        this.prisma.visit.groupBy({ by: ['status'], where: { startedAt: range }, _count: true }),
        this.prisma.visit.groupBy({ by: ['buildingId', 'status'], where: { startedAt: range }, _count: true }),
        this.prisma.doorOpenEvent.count({ where: { createdAt: range } }),
        this.prisma.doorOpenEvent.groupBy({ by: ['buildingId'], where: { createdAt: range }, _count: true }),
        this.prisma.abuseReport.count({ where: { status: 'OPEN' } }),
        this.prisma.deviceBlock.count({
          where: { liftedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
        }),
        // Serie diaria en hora argentina (agrupar en SQL evita traer todas las visitas)
        dailyCalls(this.prisma, from, to),
      ]);

    const count = (s: VisitStatus) => byStatus.find((x) => x.status === s)?._count ?? 0;
    const totalCalls = byStatus.reduce((acc, x) => acc + x._count, 0);
    const answered = count('ANSWERED');

    const perBuilding = buildings
      .map((b) => {
        const rows = byBuildingStatus.filter((r) => r.buildingId === b.id);
        const get = (s: VisitStatus) => rows.find((r) => r.status === s)?._count ?? 0;
        const total = rows.reduce((acc, r) => acc + r._count, 0);
        return {
          id: b.id,
          name: b.name,
          active: b.active,
          calls: total,
          answered: get('ANSWERED'),
          missed: get('MISSED'),
          rejected: get('REJECTED'),
          doorOpens: doorByBuilding.find((d) => d.buildingId === b.id)?._count ?? 0,
          answerRate: total ? get('ANSWERED') / total : null,
        };
      })
      .sort((a, b) => b.calls - a.calls || a.name.localeCompare(b.name, 'es'));

    const roleCount = (r: Role) => usersByRole.find((x) => x.role === r)?._count ?? 0;

    return {
      range: { from, to },
      totals: {
        buildings: buildings.filter((b) => b.active).length,
        residents: roleCount(Role.RESIDENT),
        buildingAdmins: roleCount(Role.BUILDING_ADMIN),
        systemAdmins: roleCount(Role.SYSTEM_ADMIN),
        calls: totalCalls,
        answered,
        missed: count('MISSED'),
        rejected: count('REJECTED'),
        cancelled: count('CANCELLED'),
        answerRate: totalCalls ? answered / totalCalls : null,
        doorOpens,
        openReports,
        activeBlocks,
      },
      perBuilding,
      daily,
    };
  }
}
