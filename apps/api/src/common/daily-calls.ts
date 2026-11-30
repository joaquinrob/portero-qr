import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

const DAY = 24 * 60 * 60 * 1000;
export const TZ = 'America/Argentina/Buenos_Aires';

export interface DailyCalls {
  day: string; // YYYY-MM-DD en hora argentina
  total: number;
  answered: number;
  missed: number;
}

interface Row {
  day: string;
  total: bigint;
  answered: bigint;
  missed: bigint;
}

/**
 * Llamadas por día entre `from` y `to`, en hora argentina y sin huecos (los días sin llamadas van en 0).
 * Con `buildingId` cuenta solo ese edificio; sin él, toda la plataforma.
 */
export async function dailyCalls(prisma: PrismaService, from: Date, to: Date, buildingId?: string): Promise<DailyCalls[]> {
  const byBuilding = buildingId ? Prisma.sql`AND "buildingId" = ${buildingId}` : Prisma.empty;
  const rows = await prisma.$queryRaw<Row[]>(Prisma.sql`
    SELECT to_char(date_trunc('day', "startedAt" AT TIME ZONE 'UTC' AT TIME ZONE ${TZ}), 'YYYY-MM-DD') AS day,
           COUNT(*) AS total,
           COUNT(*) FILTER (WHERE status = 'ANSWERED') AS answered,
           COUNT(*) FILTER (WHERE status = 'MISSED') AS missed
    FROM "Visit"
    WHERE "startedAt" BETWEEN ${from} AND ${to} ${byBuilding}
    GROUP BY 1 ORDER BY 1`);

  const byDay = new Map(rows.map((r) => [r.day, r]));
  const series: DailyCalls[] = [];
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
  return series;
}
