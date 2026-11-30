import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, ReportStatus } from '@prisma/client';
import { pageArgs, paginated } from '../common/pagination';
import { unitLabel } from '../common/unit-label';
import { PrismaService } from '../prisma/prisma.service';
import { activeBlockWhere } from './access-policy.service';
import { ListReportsQuery } from './dto';

/** Reportes de abuso: los crea el residente desde su historial y los revisa el administrador del sistema. */
@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: string, visitId: string, reason: string) {
    const visit = await this.prisma.visit.findFirst({
      where: { id: visitId, unit: { members: { some: { userId } } } },
      select: { id: true, buildingId: true, deviceId: true },
    });
    if (!visit) throw new NotFoundException('La visita no existe o no es de tu unidad');

    const duplicate = await this.prisma.abuseReport.findFirst({
      where: { visitId, reportedById: userId, status: ReportStatus.OPEN },
      select: { id: true },
    });
    if (duplicate) throw new ConflictException('Ya reportaste esta visita');

    return this.prisma.abuseReport.create({
      data: {
        buildingId: visit.buildingId,
        deviceId: visit.deviceId,
        visitId: visit.id,
        reportedById: userId,
        reason,
      },
    });
  }

  async list(query: ListReportsQuery) {
    const where: Prisma.AbuseReportWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.buildingId ? { buildingId: query.buildingId } : {}),
      ...(query.q
        ? {
            OR: [
              { reason: { contains: query.q, mode: 'insensitive' } },
              { building: { name: { contains: query.q, mode: 'insensitive' } } },
              { reportedBy: { name: { contains: query.q, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.abuseReport.findMany({
        where,
        include: {
          building: { select: { id: true, name: true } },
          reportedBy: { select: { name: true } },
          reviewedBy: { select: { name: true } },
          visit: {
            select: {
              id: true,
              type: true,
              status: true,
              startedAt: true,
              unit: { select: { floor: true, number: true } },
            },
          },
        },
        orderBy: { [query.sortBy]: query.order },
        ...pageArgs(query),
      }),
      this.prisma.abuseReport.count({ where }),
    ]);

    // Para cada reporte: si el dispositivo ya está bloqueado y cuántas veces lo reportaron
    const deviceIds = [...new Set(rows.map((r) => r.deviceId).filter((d): d is string => !!d))];
    const [blocks, reportCounts] = await Promise.all([
      this.prisma.deviceBlock.findMany({
        where: { deviceId: { in: deviceIds }, ...activeBlockWhere() },
        select: { deviceId: true, buildingId: true },
      }),
      this.prisma.abuseReport.groupBy({
        by: ['deviceId'],
        where: { deviceId: { in: deviceIds } },
        _count: { _all: true },
      }),
    ]);
    const blocked = new Set(blocks.map((b) => `${b.deviceId}|${b.buildingId}`));
    const countOf = new Map(reportCounts.map((c) => [c.deviceId, c._count._all]));

    const items = rows.map(({ visit, ...r }) => ({
      ...r,
      visit: visit && { ...visit, unit: undefined, unitLabel: unitLabel(visit.unit) },
      deviceBlocked: !!r.deviceId && blocked.has(`${r.deviceId}|${r.buildingId}`),
      deviceReports: r.deviceId ? (countOf.get(r.deviceId) ?? 0) : 0,
    }));
    return paginated(items, total, query);
  }

  async updateStatus(id: string, status: ReportStatus, reviewerId: string) {
    const report = await this.prisma.abuseReport.findUnique({ where: { id }, select: { id: true } });
    if (!report) throw new NotFoundException('El reporte no existe');
    const reopened = status === ReportStatus.OPEN;
    return this.prisma.abuseReport.update({
      where: { id },
      data: {
        status,
        reviewedById: reopened ? null : reviewerId,
        reviewedAt: reopened ? null : new Date(),
      },
    });
  }
}
