import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Door, DoorLockState, DoorOpenSource, LockType, Prisma, Role, VisitStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { statusTopic } from './door-topic';
import { MqttService } from './mqtt.service';

/** Después de cortar, el residente todavía puede abrirle a quien atendió durante este tiempo. */
export const OPEN_AFTER_CALL_MS = 2 * 60_000;
/** Una confirmación de la cerradura cuenta para la orden si llega dentro de este tiempo. */
const CONFIRM_WINDOW_MS = 15_000;
/** Evita abrir dos veces seguidas la misma puerta por un doble toque. */
const MIN_INTERVAL_MS = 4_000;

export class DoorError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 403 | 404 | 429 | 503 = 400,
  ) {
    super(message);
  }
}

export interface DoorOpened {
  eventId: string;
  buildingId: string;
  userId: string;
  visitId: string | null;
  doorId: string;
  doorName: string;
  seconds: number;
  /** false: la orden salió por MQTT. true: la cerradura avisó que abrió. */
  confirmed: boolean;
}

/**
 * Apertura remota (CONTRATO.md §8). Publica `{ cmd: 'open', seconds, visitId, ts }` en el tópico de la puerta
 * y escucha `{tópico}/estado`: guarda el último estado de cada cerradura y, cuando responde `{ state: 'open' }`,
 * marca como confirmada la última orden pendiente de esa puerta.
 */
@Injectable()
export class DoorService implements OnModuleInit {
  private readonly logger = new Logger('Door');
  private readonly listeners: ((e: DoorOpened) => void)[] = [];
  /** tópico de estado → puerta */
  private readonly statusTopics = new Map<string, string>();
  private readonly lastOpen = new Map<string, number>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly mqtt: MqttService,
  ) {}

  async onModuleInit() {
    this.mqtt.onMessage((topic, payload) => void this.onStatus(topic, payload));
    const doors = await this.prisma.door.findMany({ select: { id: true, mqttTopic: true } });
    for (const d of doors) this.watch(d.id, d.mqttTopic);
  }

  /** Lo usa el gateway de llamadas para avisar por Socket.IO (`door:opened`). */
  onOpened(listener: (e: DoorOpened) => void) {
    this.listeners.push(listener);
  }

  /**
   * Un residente abre una puerta de su edificio.
   * Con `visitId`: tiene que ser una visita que atendió él (en curso o recién cortada) → RESIDENT_CALL.
   * Sin visita: botón de la app → RESIDENT_APP. Sin `doorId` se abre la puerta principal.
   */
  async open(userId: string, opts: { visitId?: string | null; doorId?: string | null } = {}): Promise<DoorOpened> {
    const visitId = opts.visitId || null;
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        role: true,
        active: true,
        memberships: { select: { unitId: true } },
        building: { select: { id: true, active: true, lockType: true } },
      },
    });
    const building = user?.building;
    if (!user || !user.active || user.role !== Role.RESIDENT || !building?.active) {
      throw new DoorError('No tenés permiso para abrir la puerta', 403);
    }
    if (building.lockType === LockType.NONE) {
      throw new DoorError('El edificio no tiene cerradura eléctrica: hay que bajar a abrir');
    }
    if (!user.memberships.length) throw new DoorError('No tenés una unidad asignada', 403);

    let source: DoorOpenSource = DoorOpenSource.RESIDENT_APP;
    if (visitId) {
      const visit = await this.prisma.visit.findUnique({
        where: { id: visitId },
        select: { buildingId: true, unitId: true, status: true, answeredById: true, endedAt: true },
      });
      if (!visit || visit.buildingId !== building.id) throw new DoorError('No se encontró la visita', 404);
      if (!user.memberships.some((m) => m.unitId === visit.unitId)) {
        throw new DoorError('No sos residente de esta unidad', 403);
      }
      if (visit.status !== VisitStatus.ANSWERED || visit.answeredById !== userId) {
        throw new DoorError('Solo puede abrir quien atendió la llamada', 403);
      }
      if (visit.endedAt && Date.now() - visit.endedAt.getTime() > OPEN_AFTER_CALL_MS) {
        throw new DoorError('La llamada terminó hace rato. Usá el botón Abrir puerta de la app');
      }
      source = DoorOpenSource.RESIDENT_CALL;
    }

    const door = await this.pickDoor(building.id, opts.doorId);
    return this.send(door, { userId, visitId, source });
  }

  /** "Probar apertura" desde la ficha de la puerta (origen ADMIN). Funciona aunque la puerta esté desactivada. */
  async openAsAdmin(userId: string, buildingId: string, doorId: string) {
    const door = await this.prisma.door.findFirst({ where: { id: doorId, buildingId } });
    if (!door) throw new DoorError('No se encontró la puerta', 404);
    return this.send(door, { userId, visitId: null, source: DoorOpenSource.ADMIN });
  }

  /** Empieza a escuchar el estado de una puerta (al crearla o cambiarle el tópico). */
  watch(doorId: string, commandTopic: string) {
    for (const [topic, id] of this.statusTopics) {
      if (id === doorId && topic !== statusTopic(commandTopic)) this.unwatchTopic(topic);
    }
    const topic = statusTopic(commandTopic);
    this.statusTopics.set(topic, doorId);
    this.mqtt.subscribe(topic);
  }

  /** Deja de escuchar una puerta borrada. */
  unwatch(doorId: string) {
    for (const [topic, id] of this.statusTopics) if (id === doorId) this.unwatchTopic(topic);
  }

  /**
   * Un edificio creado después de la migración arranca sin puertas: se le crea la "Entrada principal"
   * con la configuración de Cerradura (tópico y segundos del edificio).
   */
  async ensureDefaultDoor(buildingId: string) {
    if (await this.prisma.door.count({ where: { buildingId } })) return;
    const b = await this.prisma.building.findUniqueOrThrow({
      where: { id: buildingId },
      select: { mqttTopic: true, lockOpenSeconds: true },
    });
    try {
      const door = await this.prisma.door.create({
        data: {
          buildingId,
          name: 'Entrada principal',
          mqttTopic: b.mqttTopic?.trim() || `portero/edificio/${buildingId}/cerradura`,
          openSeconds: b.lockOpenSeconds,
          isMain: true,
        },
      });
      this.watch(door.id, door.mqttTopic);
    } catch (e) {
      // Dos pedidos a la vez: el otro ya la creó
      if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')) throw e;
    }
  }

  // ─────────────────────────── Internos ───────────────────────────

  private unwatchTopic(topic: string) {
    this.statusTopics.delete(topic);
    this.mqtt.unsubscribe(topic);
  }

  private async pickDoor(buildingId: string, doorId?: string | null): Promise<Door> {
    if (doorId) {
      const door = await this.prisma.door.findFirst({ where: { id: doorId, buildingId } });
      if (!door) throw new DoorError('No se encontró la puerta', 404);
      if (!door.active) throw new DoorError(`La puerta "${door.name}" está desactivada`);
      return door;
    }
    await this.ensureDefaultDoor(buildingId);
    const main = await this.prisma.door.findFirst({ where: { buildingId, isMain: true, active: true } });
    if (!main) throw new DoorError('El edificio no tiene una puerta principal activa');
    return main;
  }

  private async send(
    door: Door,
    { userId, visitId, source }: { userId: string; visitId: string | null; source: DoorOpenSource },
  ): Promise<DoorOpened> {
    const key = `${userId}:${door.id}`;
    if (Date.now() - (this.lastOpen.get(key) ?? 0) < MIN_INTERVAL_MS) {
      throw new DoorError('La orden ya se envió, esperá unos segundos', 429);
    }
    if (!this.mqtt.connected) throw new DoorError('La cerradura no está disponible en este momento', 503);
    this.lastOpen.set(key, Date.now());
    this.watch(door.id, door.mqttTopic);

    // El evento se crea antes de publicar: la cerradura puede confirmar en milisegundos
    const event = await this.prisma.doorOpenEvent.create({
      data: { buildingId: door.buildingId, doorId: door.id, doorName: door.name, userId, visitId, source },
      select: { id: true },
    });
    try {
      await this.mqtt.publish(door.mqttTopic, { cmd: 'open', seconds: door.openSeconds, visitId, ts: Date.now() });
    } catch (err) {
      this.lastOpen.delete(key);
      await this.prisma.doorOpenEvent.delete({ where: { id: event.id } }).catch(() => undefined);
      this.logger.warn(`No se pudo publicar en ${door.mqttTopic}: ${(err as Error).message}`);
      throw new DoorError('La cerradura no está disponible en este momento', 503);
    }
    if (visitId) await this.prisma.visit.update({ where: { id: visitId }, data: { doorOpened: true } });

    const opened: DoorOpened = {
      eventId: event.id,
      buildingId: door.buildingId,
      userId,
      visitId,
      doorId: door.id,
      doorName: door.name,
      seconds: door.openSeconds,
      confirmed: false,
    };
    this.emit(opened);
    return opened;
  }

  /** `{ state }` de una cerradura: guarda el estado y, si abrió, confirma la última orden pendiente. */
  private async onStatus(topic: string, payload: unknown) {
    const doorId = this.statusTopics.get(topic);
    const state = (payload as { state?: unknown } | null)?.state;
    if (!doorId || (state !== 'open' && state !== 'closed')) return;
    try {
      const door = await this.prisma.door.update({
        where: { id: doorId },
        data: { lastState: state === 'open' ? DoorLockState.OPEN : DoorLockState.CLOSED, lastSeenAt: new Date() },
      });
      if (state !== 'open') return;

      const event = await this.prisma.doorOpenEvent.findFirst({
        where: { doorId, confirmed: false, createdAt: { gte: new Date(Date.now() - CONFIRM_WINDOW_MS) } },
        orderBy: { createdAt: 'desc' },
        select: { id: true, userId: true, visitId: true },
      });
      if (!event) return;
      const { count } = await this.prisma.doorOpenEvent.updateMany({
        where: { id: event.id, confirmed: false },
        data: { confirmed: true },
      });
      if (!count) return;
      this.emit({
        eventId: event.id,
        buildingId: door.buildingId,
        userId: event.userId ?? '',
        visitId: event.visitId,
        doorId: door.id,
        doorName: door.name,
        seconds: door.openSeconds,
        confirmed: true,
      });
    } catch (err) {
      // P2025: borraron la puerta mientras llegaba el mensaje
      this.logger.debug?.(`Estado de ${topic} ignorado: ${(err as Error).message}`);
    }
  }

  private emit(e: DoorOpened) {
    for (const l of this.listeners) l(e);
  }
}
