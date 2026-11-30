import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Door, DoorLockState, DoorOpenSource, LockType, Prisma } from '@prisma/client';
import { exportFile, ExportFormat, formatDateTime } from '../common/export';
import { pageArgs, paginated } from '../common/pagination';
import { unitLabel } from '../common/unit-label';
import { PrismaService } from '../prisma/prisma.service';
import { defaultDoorTopic, topicError } from './door-topic';
import { DoorService } from './door.service';
import { CreateDoorDto, ListDoorsQuery, UpdateDoorDto } from './dto';

const DAY_MS = 24 * 60 * 60 * 1000;
const EXPORT_LIMIT = 5000;
const RECENT_OPENS = 20;

export const SOURCE_LABEL: Record<DoorOpenSource, string> = {
  RESIDENT_CALL: 'Llamada',
  RESIDENT_APP: 'App del residente',
  GUEST_PASS: 'Pase de invitado',
  ADMIN: 'Administración',
};
const STATE_LABEL: Record<DoorLockState, string> = { OPEN: 'Abierta', CLOSED: 'Cerrada' };

/** Puerta del listado: la fila de la tabla más sus aperturas. */
export type DoorView = Door & { opens30d: number; lastOpenedAt: Date | null };

/**
 * Módulo 03 · Puertas (JM). CRUD de la administración del edificio: cada puerta tiene su tópico MQTT,
 * segundos de apertura y una sola es la principal (la que se abre desde una llamada).
 */
@Injectable()
export class DoorsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly door: DoorService,
  ) {}

  // ─────────────────────────── Administración ───────────────────────────

  async list(buildingId: string, query: ListDoorsQuery) {
    await this.door.ensureDefaultDoor(buildingId);
    const where = this.listWhere(buildingId, query);
    const [rows, total] = await Promise.all([
      this.prisma.door.findMany({ where, orderBy: this.orderBy(query), ...pageArgs(query) }),
      this.prisma.door.count({ where }),
    ]);
    return paginated(await this.withOpens(rows), total, query);
  }

  /** Ficha: datos, estado de la cerradura, estadísticas y últimas aperturas. */
  async findOne(buildingId: string, id: string) {
    const door = await this.findOwned(buildingId, id);
    const since = new Date(Date.now() - 30 * DAY_MS);
    const [total, confirmed, last30Days, bySource, recent] = await Promise.all([
      this.prisma.doorOpenEvent.count({ where: { doorId: id } }),
      this.prisma.doorOpenEvent.count({ where: { doorId: id, confirmed: true } }),
      this.prisma.doorOpenEvent.count({ where: { doorId: id, createdAt: { gte: since } } }),
      this.prisma.doorOpenEvent.groupBy({ by: ['source'], where: { doorId: id }, _count: true }),
      this.prisma.doorOpenEvent.findMany({
        where: { doorId: id },
        orderBy: { createdAt: 'desc' },
        take: RECENT_OPENS,
        select: {
          id: true,
          source: true,
          confirmed: true,
          createdAt: true,
          user: { select: { id: true, name: true } },
          visit: { select: { id: true, unit: { select: { floor: true, number: true } } } },
        },
      }),
    ]);
    const lastOpenedAt = recent[0]?.createdAt ?? null;
    return {
      ...door,
      opens30d: last30Days,
      lastOpenedAt,
      stats: {
        total,
        confirmed,
        last30Days,
        bySource: Object.fromEntries(
          Object.keys(SOURCE_LABEL).map((s) => [s, bySource.find((b) => b.source === s)?._count ?? 0]),
        ) as Record<DoorOpenSource, number>,
      },
      recentOpens: recent.map(({ visit, ...e }) => ({
        ...e,
        visit: visit ? { id: visit.id, unitLabel: unitLabel(visit.unit) } : null,
      })),
    };
  }

  async create(buildingId: string, dto: CreateDoorDto) {
    const existing = await this.prisma.door.count({ where: { buildingId } });
    const mqttTopic = dto.mqttTopic ? this.checkTopic(dto.mqttTopic) : await this.freeTopic(buildingId, dto.name);
    // La primera puerta del edificio es la principal sí o sí
    const isMain = existing === 0 || !!dto.isMain;
    const active = dto.active ?? true;
    if (isMain && !active) throw new BadRequestException('La puerta principal tiene que estar activa');

    const door = await this.saveUnique(() =>
      this.prisma.$transaction(async (tx) => {
        if (isMain) await tx.door.updateMany({ where: { buildingId, isMain: true }, data: { isMain: false } });
        return tx.door.create({
          data: {
            buildingId,
            name: dto.name,
            location: dto.location ?? null,
            mqttTopic,
            openSeconds: dto.openSeconds ?? 5,
            isMain,
            active,
          },
        });
      }),
    );
    this.door.watch(door.id, door.mqttTopic);
    return this.findOne(buildingId, door.id);
  }

  async update(buildingId: string, id: string, dto: UpdateDoorDto) {
    const door = await this.findOwned(buildingId, id);
    if (dto.isMain === false && door.isMain) {
      throw new BadRequestException('Para cambiar la puerta principal, marcá otra como principal');
    }
    const makeMain = dto.isMain === true && !door.isMain;
    const active = dto.active ?? door.active;
    if (makeMain && !active) throw new BadRequestException('La puerta principal tiene que estar activa');
    const mqttTopic = dto.mqttTopic !== undefined ? this.checkTopic(dto.mqttTopic) : undefined;

    const updated = await this.saveUnique(() =>
      this.prisma.$transaction(async (tx) => {
        if (makeMain) await tx.door.updateMany({ where: { buildingId, isMain: true }, data: { isMain: false } });
        const saved = await tx.door.update({
          where: { id },
          data: {
            name: dto.name,
            location: dto.location === undefined ? undefined : dto.location,
            mqttTopic,
            openSeconds: dto.openSeconds,
            active: dto.active,
            isMain: makeMain ? true : undefined,
          },
        });
        // Si se desactiva la principal, pasa a serlo otra puerta activa (si hay)
        if (saved.isMain && !saved.active) await this.promoteAnother(tx, buildingId, id);
        return saved;
      }),
    );
    if (mqttTopic && mqttTopic !== door.mqttTopic) this.door.watch(updated.id, updated.mqttTopic);
    return this.findOne(buildingId, id);
  }

  /** Borra la puerta. Sus aperturas quedan en el historial (con el nombre copiado en `doorName`). */
  async remove(buildingId: string, id: string) {
    const door = await this.findOwned(buildingId, id);
    const others = await this.prisma.door.count({ where: { buildingId, id: { not: id } } });
    if (!others) {
      throw new BadRequestException(
        'El edificio tiene que tener al menos una puerta. Para no usar la apertura remota, desactivala en Cerradura',
      );
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.door.delete({ where: { id } });
      if (door.isMain) await this.promoteAnother(tx, buildingId, id);
    });
    this.door.unwatch(id);
    return { ok: true };
  }

  async export(buildingId: string, query: ListDoorsQuery, format: ExportFormat) {
    await this.door.ensureDefaultDoor(buildingId);
    const rows = await this.prisma.door.findMany({
      where: this.listWhere(buildingId, query),
      orderBy: this.orderBy(query),
      take: EXPORT_LIMIT,
    });
    const items = await this.withOpens(rows);
    const now = new Date();
    return exportFile(format, {
      title: 'Puertas del edificio',
      subtitle: query.active === undefined ? undefined : query.active ? 'Solo activas' : 'Solo desactivadas',
      fileName: `puertas-${now.toISOString().slice(0, 10)}`,
      rows: items,
      columns: [
        { header: 'Nombre', width: 18, value: (d) => d.name },
        { header: 'Ubicación', width: 22, value: (d) => d.location },
        { header: 'Tópico MQTT', width: 34, value: (d) => d.mqttTopic },
        { header: 'Segundos', width: 8, value: (d) => d.openSeconds },
        { header: 'Principal', width: 8, value: (d) => (d.isMain ? 'Sí' : 'No') },
        { header: 'Activa', width: 7, value: (d) => (d.active ? 'Sí' : 'No') },
        { header: 'Estado', width: 9, value: (d) => (d.lastState ? STATE_LABEL[d.lastState] : 'Sin datos') },
        { header: 'Último aviso', width: 14, value: (d) => formatDateTime(d.lastSeenAt) },
        { header: 'Aperturas 30 días', width: 10, value: (d) => d.opens30d },
        { header: 'Última apertura', width: 14, value: (d) => formatDateTime(d.lastOpenedAt) },
        { header: 'Alta', width: 14, value: (d) => formatDateTime(d.createdAt) },
      ],
    });
  }

  // ─────────────────────────── Residente ───────────────────────────

  /** Puertas que el residente puede abrir desde la app (vacío si el edificio no tiene cerradura). */
  async forResident(buildingId: string) {
    const building = await this.prisma.building.findUnique({ where: { id: buildingId }, select: { lockType: true } });
    if (!building || building.lockType === LockType.NONE) return [];
    await this.door.ensureDefaultDoor(buildingId);
    return this.prisma.door.findMany({
      where: { buildingId, active: true },
      orderBy: [{ isMain: 'desc' }, { name: 'asc' }],
      select: { id: true, name: true, isMain: true, openSeconds: true },
    });
  }

  // ─────────────────────────── Internos ───────────────────────────

  private listWhere(buildingId: string, query: ListDoorsQuery): Prisma.DoorWhereInput {
    const where: Prisma.DoorWhereInput = { buildingId };
    if (query.active !== undefined) where.active = query.active;
    if (query.q) {
      where.OR = [
        { name: { contains: query.q, mode: 'insensitive' } },
        { location: { contains: query.q, mode: 'insensitive' } },
        { mqttTopic: { contains: query.q, mode: 'insensitive' } },
      ];
    }
    return where;
  }

  private orderBy(query: ListDoorsQuery): Prisma.DoorOrderByWithRelationInput[] {
    const first: Prisma.DoorOrderByWithRelationInput =
      query.sortBy === 'lastSeenAt'
        ? { lastSeenAt: { sort: query.order, nulls: 'last' } }
        : { [query.sortBy]: query.order };
    return [first, { name: 'asc' }, { id: 'asc' }];
  }

  /** Aperturas de los últimos 30 días y la última, para las puertas de la página. */
  private async withOpens(rows: Door[]): Promise<DoorView[]> {
    if (!rows.length) return [];
    const ids = rows.map((d) => d.id);
    const since = new Date(Date.now() - 30 * DAY_MS);
    const [recent, last] = await Promise.all([
      this.prisma.doorOpenEvent.groupBy({
        by: ['doorId'],
        where: { doorId: { in: ids }, createdAt: { gte: since } },
        _count: true,
      }),
      this.prisma.doorOpenEvent.groupBy({ by: ['doorId'], where: { doorId: { in: ids } }, _max: { createdAt: true } }),
    ]);
    return rows.map((d) => ({
      ...d,
      opens30d: recent.find((r) => r.doorId === d.id)?._count ?? 0,
      lastOpenedAt: last.find((r) => r.doorId === d.id)?._max.createdAt ?? null,
    }));
  }

  private async findOwned(buildingId: string, id: string) {
    const door = await this.prisma.door.findFirst({ where: { id, buildingId } });
    if (!door) throw new NotFoundException('No se encontró la puerta');
    return door;
  }

  private checkTopic(topic: string) {
    const error = topicError(topic);
    if (error) throw new BadRequestException(error);
    return topic;
  }

  /** Tópico sugerido que no use otra puerta (agrega -2, -3… si hace falta). */
  private async freeTopic(buildingId: string, name: string) {
    for (let i = 0; i < 50; i++) {
      const topic = defaultDoorTopic(buildingId, name, i ? i + 1 : 0);
      if (!(await this.prisma.door.findUnique({ where: { mqttTopic: topic }, select: { id: true } }))) return topic;
    }
    throw new ConflictException('No se pudo armar el tópico, escribí uno');
  }

  private async promoteAnother(tx: Prisma.TransactionClient, buildingId: string, exceptId: string) {
    const next = await tx.door.findFirst({
      where: { buildingId, id: { not: exceptId }, active: true },
      orderBy: { createdAt: 'asc' },
    });
    if (next) {
      await tx.door.update({ where: { id: exceptId }, data: { isMain: false } }).catch(() => undefined);
      await tx.door.update({ where: { id: next.id }, data: { isMain: true } });
    }
  }

  /** Nombre repetido en el edificio o tópico usado por otra puerta → 409 con un mensaje claro. */
  private async saveUnique<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        const target = String((e.meta as { target?: unknown } | undefined)?.target ?? '');
        throw new ConflictException(
          target.includes('mqttTopic') ? 'Ese tópico ya lo usa otra puerta' : 'Ya hay una puerta con ese nombre',
        );
      }
      throw e;
    }
  }
}
