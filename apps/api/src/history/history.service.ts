import { Injectable, NotFoundException } from '@nestjs/common';
import { CallType, MessageKind, Prisma, VisitStatus } from '@prisma/client';
import { exportFile, ExportFormat, formatDateTime } from '../common/export';
import { pageArgs, paginated } from '../common/pagination';
import { requireMembership, residentUnitIds } from '../common/resident-scope';
import { unitLabel } from '../common/unit-label';
import { PrismaService } from '../prisma/prisma.service';
import { activeBlockWhere } from '../security/access-policy.service';
import { ListMessagesQuery, ListVisitsQuery } from './dto';

const EXPORT_LIMIT = 5000;

export const VISIT_STATUS_LABEL: Record<VisitStatus, string> = {
  RINGING: 'Sonando',
  ANSWERED: 'Atendida',
  MISSED: 'Perdida',
  REJECTED: 'Rechazada',
  CANCELLED: 'Cancelada',
};

export const CALL_TYPE_LABEL: Record<CallType, string> = {
  VOICE: 'Voz',
  VIDEO: 'Video',
  RING: 'Timbre',
};

const VISIT_LIST_INCLUDE = {
  unit: { select: { id: true, floor: true, number: true } },
  answeredBy: { select: { name: true } },
  messages: {
    orderBy: { createdAt: 'asc' },
    select: { id: true, kind: true, sender: true, text: true, createdAt: true, readAt: true },
  },
} satisfies Prisma.VisitInclude;

/** Visitas, llamadas perdidas y mensajes dejados. */
@Injectable()
export class HistoryService {
  constructor(private readonly prisma: PrismaService) {}

  // ─────────────────────────── Residente ───────────────────────────

  async residentVisits(userId: string, query: ListVisitsQuery) {
    const unitIds = await this.scopeUnits(userId, query.unitId);
    const where = this.visitsWhere(query, { unitId: { in: unitIds } }, false);
    const [rows, total] = await Promise.all([
      this.prisma.visit.findMany({
        where,
        include: {
          ...VISIT_LIST_INCLUDE,
          reports: { where: { reportedById: userId }, select: { id: true, status: true } },
        },
        orderBy: [{ [query.sortBy]: query.order }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.visit.count({ where }),
    ]);
    const items = rows.map(({ unit, reports, deviceId: _device, latitude: _lat, longitude: _lng, ...v }) => ({
      ...v,
      unitLabel: unitLabel(unit),
      reported: reports.length > 0,
    }));
    return paginated(items, total, query);
  }

  async residentMessages(userId: string, query: ListMessagesQuery) {
    const unitIds = await this.scopeUnits(userId, query.unitId);
    const base: Prisma.MessageWhereInput = { unitId: { in: unitIds }, kind: MessageKind.LEFT_MESSAGE };
    const where: Prisma.MessageWhereInput = {
      ...base,
      ...(query.unread === true ? { readAt: null } : query.unread === false ? { readAt: { not: null } } : {}),
      ...(query.q ? { text: { contains: query.q, mode: 'insensitive' } } : {}),
    };
    const [rows, total, unreadCount] = await Promise.all([
      this.prisma.message.findMany({
        where,
        include: { unit: { select: { floor: true, number: true } } },
        orderBy: [{ createdAt: query.order }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.message.count({ where }),
      this.prisma.message.count({ where: { ...base, readAt: null } }),
    ]);
    const items = rows.map(({ unit, ...m }) => ({ ...m, unitLabel: unitLabel(unit) }));
    return { ...paginated(items, total, query), unreadCount };
  }

  async markRead(userId: string, id: string) {
    const unitIds = await residentUnitIds(this.prisma, userId);
    const message = await this.prisma.message.findFirst({ where: { id, unitId: { in: unitIds } } });
    if (!message) throw new NotFoundException('El mensaje no existe');
    if (message.readAt) return message;
    return this.prisma.message.update({ where: { id }, data: { readAt: new Date() } });
  }

  // ─────────────────────────── Administración ───────────────────────────

  async adminVisits(buildingId: string, query: ListVisitsQuery) {
    const where = this.visitsWhere(query, { buildingId }, true);
    const [rows, total] = await Promise.all([
      this.prisma.visit.findMany({
        where,
        include: { ...VISIT_LIST_INCLUDE, _count: { select: { reports: true } } },
        orderBy: [{ [query.sortBy]: query.order }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.visit.count({ where }),
    ]);
    const blocked = await this.blockedDevices(
      buildingId,
      rows.map((r) => r.deviceId),
    );
    const items = rows.map(({ unit, _count, ...v }) => ({
      ...v,
      unitLabel: unitLabel(unit),
      reports: _count.reports,
      deviceBlocked: blocked.has(v.deviceId),
    }));
    return paginated(items, total, query);
  }

  async adminVisit(buildingId: string, id: string) {
    const visit = await this.prisma.visit.findFirst({
      where: { id, buildingId },
      include: {
        ...VISIT_LIST_INCLUDE,
        device: { select: { id: true, userAgent: true, createdAt: true, lastSeenAt: true } },
        doorEvents: { orderBy: { createdAt: 'asc' }, select: { id: true, source: true, confirmed: true, createdAt: true } },
        reports: {
          orderBy: { createdAt: 'desc' },
          select: { id: true, reason: true, status: true, createdAt: true, reportedBy: { select: { name: true } } },
        },
      },
    });
    if (!visit) throw new NotFoundException('La visita no existe');

    const [deviceVisits, block] = await Promise.all([
      this.prisma.visit.count({ where: { buildingId, deviceId: visit.deviceId } }),
      this.prisma.deviceBlock.findFirst({
        where: { buildingId, deviceId: visit.deviceId, ...activeBlockWhere() },
        select: { id: true, reason: true, expiresAt: true, createdAt: true },
      }),
    ]);
    const { unit, ...rest } = visit;
    return { ...rest, unitLabel: unitLabel(unit), deviceVisits, deviceBlock: block };
  }

  async adminExport(buildingId: string, query: ListVisitsQuery, format: ExportFormat) {
    const rows = await this.prisma.visit.findMany({
      where: this.visitsWhere(query, { buildingId }, true),
      include: VISIT_LIST_INCLUDE,
      orderBy: [{ [query.sortBy]: query.order }, { id: 'asc' }],
      take: EXPORT_LIMIT,
    });
    const building = await this.prisma.building.findUniqueOrThrow({ where: { id: buildingId }, select: { name: true } });
    const range = [query.from && `desde ${formatDateTime(new Date(query.from))}`, query.to && `hasta ${formatDateTime(new Date(query.to))}`]
      .filter(Boolean)
      .join(' ');
    const today = new Date().toISOString().slice(0, 10);

    return exportFile(format, {
      title: `Registro de visitas · ${building.name}`,
      subtitle: range || undefined,
      fileName: `visitas-${today}`,
      rows,
      columns: [
        { header: 'Fecha y hora', width: 16, value: (v) => formatDateTime(v.startedAt) },
        { header: 'Unidad', width: 8, value: (v) => unitLabel(v.unit) },
        { header: 'Tipo', width: 8, value: (v) => CALL_TYPE_LABEL[v.type] },
        { header: 'Estado', width: 10, value: (v) => VISIT_STATUS_LABEL[v.status] },
        { header: 'Atendió', width: 18, value: (v) => v.answeredBy?.name ?? '' },
        { header: 'Duración', width: 9, value: (v) => duration(v.answeredAt, v.endedAt) },
        { header: 'Distancia (m)', width: 11, value: (v) => (v.distanceMeters === null ? '' : Math.round(v.distanceMeters)) },
        { header: 'Puerta', width: 8, value: (v) => (v.doorOpened ? 'Abierta' : '') },
        { header: 'Dispositivo', width: 12, value: (v) => v.deviceId.slice(0, 8) },
        { header: 'Mensajes', width: 30, value: (v) => v.messages.map((m) => m.text).join(' / ') },
      ],
    });
  }

  // ─────────────────────────── Internos ───────────────────────────

  private async scopeUnits(userId: string, unitId?: string) {
    if (unitId) return [(await requireMembership(this.prisma, userId, unitId)).unitId];
    return residentUnitIds(this.prisma, userId);
  }

  private visitsWhere(query: ListVisitsQuery, scope: Prisma.VisitWhereInput, admin: boolean): Prisma.VisitWhereInput {
    const where: Prisma.VisitWhereInput = { ...scope };
    if (query.status) where.status = query.status;
    if (query.type) where.type = query.type;
    if (query.from || query.to) {
      where.startedAt = {
        ...(query.from ? { gte: new Date(query.from) } : {}),
        ...(query.to ? { lt: new Date(query.to) } : {}),
      };
    }
    const and: Prisma.VisitWhereInput[] = [];
    if (admin && query.unitId) and.push({ unitId: query.unitId });
    if (admin && query.deviceId) and.push({ deviceId: query.deviceId });
    if (query.q) {
      const or: Prisma.VisitWhereInput[] = [
        { answeredBy: { name: { contains: query.q, mode: 'insensitive' } } },
        { messages: { some: { text: { contains: query.q, mode: 'insensitive' } } } },
      ];
      if (admin) or.push({ deviceId: { startsWith: query.q } });
      and.push({ OR: or });
    }
    if (and.length) where.AND = and;
    return where;
  }

  private async blockedDevices(buildingId: string, deviceIds: string[]) {
    const blocks = await this.prisma.deviceBlock.findMany({
      where: { buildingId, deviceId: { in: [...new Set(deviceIds)] }, ...activeBlockWhere() },
      select: { deviceId: true },
    });
    return new Set(blocks.map((b) => b.deviceId));
  }
}

function duration(from: Date | null, to: Date | null) {
  if (!from || !to) return '';
  const secs = Math.max(0, Math.round((to.getTime() - from.getTime()) / 1000));
  return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
}
