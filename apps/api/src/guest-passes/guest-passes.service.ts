import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { exportFile, ExportFormat, formatDateTime } from '../common/export';
import { pageArgs, paginated } from '../common/pagination';
import { requireMembership, residentUnitIds } from '../common/resident-scope';
import { unitLabel } from '../common/unit-label';
import { PrismaService } from '../prisma/prisma.service';
import { PushService } from '../push/push.service';
import { CreateGuestPassDto, ListGuestPassesQuery, UpdateGuestPassDto } from './dto';
import {
  generatePassCode,
  normalizePassCode,
  PASS_STATUS_LABEL,
  passStatus,
  passStatusWhere,
} from './pass-status';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Un pase dura como mucho un mes y se puede programar hasta 3 meses antes. */
const MAX_DURATION_MS = 31 * DAY_MS;
const MAX_ADVANCE_MS = 92 * DAY_MS;
const EXPORT_LIMIT = 5000;

const PASS_INCLUDE = {
  unit: { select: { id: true, floor: true, number: true } },
  createdBy: { select: { id: true, name: true } },
} satisfies Prisma.GuestPassInclude;

type PassRow = Prisma.GuestPassGetPayload<{ include: typeof PASS_INCLUDE }>;

/** Pases con día y horario que el residente comparte con su invitado. */
@Injectable()
export class GuestPassesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly push: PushService,
  ) {}

  // ─────────────────────────── Residente ───────────────────────────

  async list(userId: string, query: ListGuestPassesQuery) {
    const where = await this.listWhere(userId, query);
    const [rows, total] = await Promise.all([
      this.prisma.guestPass.findMany({
        where,
        include: PASS_INCLUDE,
        orderBy: [{ [query.sortBy]: query.order }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.guestPass.count({ where }),
    ]);
    const now = new Date();
    return paginated(
      rows.map((p) => this.view(p, now)),
      total,
      query,
    );
  }

  async findOne(userId: string, id: string) {
    return this.view(await this.findOwned(userId, id));
  }

  async create(userId: string, dto: CreateGuestPassDto) {
    const { unit } = await requireMembership(this.prisma, userId, dto.unitId);
    const validFrom = new Date(dto.validFrom);
    const validTo = new Date(dto.validTo);
    this.assertWindow(validFrom, validTo);

    // El código es único: ante una colisión (muy improbable) se reintenta con otro
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const pass = await this.prisma.guestPass.create({
          data: { unitId: unit.id, createdById: userId, guestName: dto.guestName, code: generatePassCode(), validFrom, validTo },
          include: PASS_INCLUDE,
        });
        return this.view(pass);
      } catch (e) {
        if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')) throw e;
      }
    }
    throw new ConflictException('No se pudo generar el código del pase, probá de nuevo');
  }

  async update(userId: string, id: string, dto: UpdateGuestPassDto) {
    const pass = await this.findOwned(userId, id);
    const status = passStatus(pass);
    if (status === 'USED' || status === 'REVOKED') {
      throw new BadRequestException('No se puede modificar un pase usado o anulado');
    }
    const validFrom = dto.validFrom ? new Date(dto.validFrom) : pass.validFrom;
    const validTo = dto.validTo ? new Date(dto.validTo) : pass.validTo;
    if (dto.validFrom || dto.validTo) this.assertWindow(validFrom, validTo, pass.validFrom);

    const updated = await this.prisma.guestPass.update({
      where: { id: pass.id },
      data: { guestName: dto.guestName, validFrom, validTo },
      include: PASS_INCLUDE,
    });
    return this.view(updated);
  }

  /** Baja lógica: el pase queda anulado en el historial. */
  async revoke(userId: string, id: string) {
    const pass = await this.findOwned(userId, id);
    if (pass.revokedAt) throw new BadRequestException('El pase ya estaba anulado');
    if (pass.usedAt) throw new BadRequestException('El pase ya fue usado');
    const updated = await this.prisma.guestPass.update({
      where: { id: pass.id },
      data: { revokedAt: new Date() },
      include: PASS_INCLUDE,
    });
    return this.view(updated);
  }

  async export(userId: string, query: ListGuestPassesQuery, format: ExportFormat) {
    const rows = await this.prisma.guestPass.findMany({
      where: await this.listWhere(userId, query),
      include: PASS_INCLUDE,
      orderBy: [{ [query.sortBy]: query.order }, { id: 'asc' }],
      take: EXPORT_LIMIT,
    });
    const now = new Date();
    const items = rows.map((p) => this.view(p, now));
    return exportFile(format, {
      title: 'Pases de invitado',
      subtitle: query.status ? `Estado: ${PASS_STATUS_LABEL[query.status]}` : undefined,
      fileName: `pases-de-invitado-${now.toISOString().slice(0, 10)}`,
      rows: items,
      columns: [
        { header: 'Código', width: 10, value: (p) => p.code },
        { header: 'Invitado', width: 24, value: (p) => p.guestName },
        { header: 'Unidad', width: 8, value: (p) => p.unitLabel },
        { header: 'Desde', width: 16, value: (p) => formatDateTime(p.validFrom) },
        { header: 'Hasta', width: 16, value: (p) => formatDateTime(p.validTo) },
        { header: 'Estado', width: 10, value: (p) => PASS_STATUS_LABEL[p.status] },
        { header: 'Usado', width: 16, value: (p) => formatDateTime(p.usedAt) },
        { header: 'Creado por', width: 20, value: (p) => p.createdBy?.name ?? '' },
      ],
    });
  }

  // ─────────────────────────── Visitante ───────────────────────────

  /** El invitado escribe su código en el portero: se muestra para quién es y si sirve ahora. */
  async preview(buildingId: string, rawCode: string) {
    const pass = await this.findByCode(buildingId, rawCode);
    const status = passStatus(pass);
    return {
      guestName: pass.guestName,
      unitLabel: unitLabel(pass.unit),
      validFrom: pass.validFrom,
      validTo: pass.validTo,
      status,
      usable: status === 'ACTIVE',
    };
  }

  /** Marca el pase como usado y avisa a la unidad que llegó su invitado. */
  async use(buildingId: string, rawCode: string) {
    const pass = await this.findByCode(buildingId, rawCode);
    const status = passStatus(pass);
    if (status !== 'ACTIVE') throw new BadRequestException(this.unusableMessage(status));

    const now = new Date();
    // Condición en el update para que dos usos simultáneos no lo consuman dos veces
    const { count } = await this.prisma.guestPass.updateMany({
      where: { id: pass.id, usedAt: null, revokedAt: null, validFrom: { lte: now }, validTo: { gt: now } },
      data: { usedAt: now },
    });
    if (!count) throw new BadRequestException('El pase ya no está vigente');

    const label = unitLabel(pass.unit);
    void this.push.sendToUnit(
      pass.unitId,
      { kind: 'guest', passId: pass.id, guestName: pass.guestName, unitLabel: label, url: `/residente/invitados/${pass.id}` },
      { urgent: true, ttlSeconds: 10 * 60 },
    );
    return { guestName: pass.guestName, unitLabel: label, usedAt: now };
  }

  // ─────────────────────────── Internos ───────────────────────────

  private async listWhere(userId: string, query: ListGuestPassesQuery): Promise<Prisma.GuestPassWhereInput> {
    const unitIds = query.unitId
      ? [(await requireMembership(this.prisma, userId, query.unitId)).unitId]
      : await residentUnitIds(this.prisma, userId);
    const where: Prisma.GuestPassWhereInput = { unitId: { in: unitIds } };
    if (query.status) Object.assign(where, passStatusWhere(query.status));
    if (query.q) {
      where.AND = [
        {
          OR: [
            { guestName: { contains: query.q, mode: 'insensitive' } },
            { code: { contains: normalizePassCode(query.q) } },
          ],
        },
      ];
    }
    return where;
  }

  private async findOwned(userId: string, id: string) {
    const unitIds = await residentUnitIds(this.prisma, userId);
    const pass = await this.prisma.guestPass.findFirst({ where: { id, unitId: { in: unitIds } }, include: PASS_INCLUDE });
    if (!pass) throw new NotFoundException('El pase no existe');
    return pass;
  }

  private async findByCode(buildingId: string, rawCode: string) {
    const pass = await this.prisma.guestPass.findFirst({
      where: { code: normalizePassCode(rawCode), unit: { buildingId } },
      include: PASS_INCLUDE,
    });
    if (!pass) throw new NotFoundException('No encontramos un pase con ese código en este edificio');
    return pass;
  }

  /** `previousFrom`: al editar, se permite dejar el inicio original aunque ya haya pasado. */
  private assertWindow(validFrom: Date, validTo: Date, previousFrom?: Date) {
    const now = Date.now();
    if (validTo <= validFrom) throw new BadRequestException('La fecha de fin tiene que ser posterior a la de inicio');
    if (validTo.getTime() <= now) throw new BadRequestException('El pase tiene que terminar en el futuro');
    if (validTo.getTime() - validFrom.getTime() > MAX_DURATION_MS) {
      throw new BadRequestException('Un pase puede durar como máximo 31 días');
    }
    if (validFrom.getTime() - now > MAX_ADVANCE_MS) {
      throw new BadRequestException('Se puede programar un pase hasta 3 meses antes');
    }
    const startUnchanged = previousFrom && previousFrom.getTime() === validFrom.getTime();
    if (!startUnchanged && validFrom.getTime() < now - 5 * 60 * 1000) {
      throw new BadRequestException('La fecha de inicio no puede estar en el pasado');
    }
  }

  private unusableMessage(status: ReturnType<typeof passStatus>) {
    switch (status) {
      case 'UPCOMING':
        return 'Tu pase todavía no está vigente. Revisá el día y horario.';
      case 'EXPIRED':
        return 'Tu pase venció.';
      case 'USED':
        return 'Este pase ya fue usado.';
      default:
        return 'Este pase fue anulado por el residente.';
    }
  }

  private view(p: PassRow, now = new Date()) {
    const { unit, ...rest } = p;
    return { ...rest, unitLabel: unitLabel(unit), status: passStatus(p, now) };
  }
}
