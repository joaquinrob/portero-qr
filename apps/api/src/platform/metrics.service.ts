import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma, Role, VisitStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

const DAY = 24 * 60 * 60 * 1000;
const TZ = 'America/Argentina/Buenos_Aires';

interface DailyRow {
  day: string;
  total: bigint;
  answered: bigint;
  missed: bigint;
}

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
        this.prisma.$queryRaw<DailyRow[]>(Prisma.sql`
          SELECT to_char(date_trunc('day', "startedAt" AT TIME ZONE 'UTC' AT TIME ZONE ${TZ}), 'YYYY-MM-DD') AS day,
                 COUNT(*) AS total,
                 COUNT(*) FILTER (WHERE status = 'ANSWERED') AS answered,
                 COUNT(*) FILTER (WHERE status = 'MISSED') AS missed
          FROM "Visit"
          WHERE "startedAt" BETWEEN ${from} AND ${to}
          GROUP BY 1 ORDER BY 1`),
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

    // Rellenar los días sin visitas para que el gráfico no tenga huecos
    const byDay = new Map(daily.map((d) => [d.day, d]));
    const series: { day: string; total: number; answered: number; missed: number }[] = [];
    const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ });
    for (let t = from.getTime(); t <= to.getTime() + DAY / 2; t += DAY) {
      const day = fmt.format(new Date(t));
      if (series.at(-1)?.day === day) continue;
      const row = byDay.get(day);
      series.push({
        day,
        total: Number(row?.total ?? 0),
        answered: Number(row?.answered ?? 0),
        missed: Number(row?.missed ?? 0),
      });
    }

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
      daily: series,
    };
  }
}
