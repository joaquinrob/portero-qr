import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { DoorOpenSource, LockType, Role, VisitStatus } from '@prisma/client';
import { defaultMqttTopic } from '../buildings/buildings.service';
import { PrismaService } from '../prisma/prisma.service';
import { MqttService } from './mqtt.service';

/** Después de cortar, el residente todavía puede abrirle a quien atendió durante este tiempo. */
export const OPEN_AFTER_CALL_MS = 2 * 60_000;
/** Una confirmación de la cerradura cuenta para la orden si llega dentro de este tiempo. */
const CONFIRM_WINDOW_MS = 15_000;
/** Evita abrir dos veces seguidas por un doble toque. */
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
  seconds: number;
  /** false: la orden salió por MQTT. true: la cerradura avisó que abrió. */
  confirmed: boolean;
}

export const statusTopic = (commandTopic: string) => `${commandTopic}/estado`;

/**
 * Apertura remota (CONTRATO.md §8). Publica `{ cmd: 'open', seconds, visitId, ts }` en el tópico del edificio
 * y escucha `{tópico}/estado`: cuando la cerradura (ESP32 o el simulador) responde `{ state: 'open' }`,
 * marca el DoorOpenEvent como confirmado.
 */
@Injectable()
export class DoorService implements OnModuleInit {
  private readonly logger = new Logger('Door');
  private readonly listeners: ((e: DoorOpened) => void)[] = [];
  /** tópico de estado → edificio */
  private readonly statusTopics = new Map<string, string>();
  private readonly lastOpen = new Map<string, number>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly mqtt: MqttService,
  ) {}

  async onModuleInit() {
    this.mqtt.onMessage((topic, payload) => void this.onStatus(topic, payload));
    const buildings = await this.prisma.building.findMany({
      where: { lockType: LockType.MQTT_RELAY, active: true },
      select: { id: true, mqttTopic: true },
    });
    for (const b of buildings) this.watch(b.id, b.mqttTopic || defaultMqttTopic(b.id));
  }

  /** Lo usa el gateway de llamadas para avisar por Socket.IO (`door:opened`). */
  onOpened(listener: (e: DoorOpened) => void) {
    this.listeners.push(listener);
  }

  /**
   * Abre la puerta del edificio del residente.
   * Con `visitId`: tiene que ser una visita que atendió él (en curso o recién cortada) → RESIDENT_CALL.
   * Sin visita: botón de la app → RESIDENT_APP.
   */
  async open(userId: string, visitId?: string | null): Promise<DoorOpened> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        role: true,
        active: true,
        memberships: { select: { unitId: true } },
        building: { select: { id: true, active: true, lockType: true, lockOpenSeconds: true, mqttTopic: true } },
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

    const last = this.lastOpen.get(userId) ?? 0;
    if (Date.now() - last < MIN_INTERVAL_MS) throw new DoorError('La orden ya se envió, esperá unos segundos', 429);
    if (!this.mqtt.connected) throw new DoorError('La cerradura no está disponible en este momento', 503);
    this.lastOpen.set(userId, Date.now());

    const topic = building.mqttTopic || defaultMqttTopic(building.id);
    this.watch(building.id, topic);
    const seconds = building.lockOpenSeconds;

    // El evento se crea antes de publicar: la cerradura puede confirmar en milisegundos
    const event = await this.prisma.doorOpenEvent.create({
      data: { buildingId: building.id, userId, visitId: visitId ?? null, source },
      select: { id: true },
    });
    try {
      await this.mqtt.publish(topic, { cmd: 'open', seconds, visitId: visitId ?? null, ts: Date.now() });
    } catch (err) {
      this.lastOpen.delete(userId);
      await this.prisma.doorOpenEvent.delete({ where: { id: event.id } }).catch(() => undefined);
      this.logger.warn(`No se pudo publicar en ${topic}: ${(err as Error).message}`);
      throw new DoorError('La cerradura no está disponible en este momento', 503);
    }
    if (visitId) await this.prisma.visit.update({ where: { id: visitId }, data: { doorOpened: true } });

    const opened: DoorOpened = {
      eventId: event.id,
      buildingId: building.id,
      userId,
      visitId: visitId ?? null,
      seconds,
      confirmed: false,
    };
    this.emit(opened);
    return opened;
  }

  private watch(buildingId: string, commandTopic: string) {
    const topic = statusTopic(commandTopic);
    this.statusTopics.set(topic, buildingId);
    this.mqtt.subscribe(topic);
  }

  /** `{ state: 'open' }` de la cerradura → confirma la última orden pendiente de ese edificio. */
  private async onStatus(topic: string, payload: unknown) {
    const buildingId = this.statusTopics.get(topic);
    if (!buildingId || (payload as { state?: unknown } | null)?.state !== 'open') return;
    try {
      const event = await this.prisma.doorOpenEvent.findFirst({
        where: { buildingId, confirmed: false, createdAt: { gte: new Date(Date.now() - CONFIRM_WINDOW_MS) } },
        orderBy: { createdAt: 'desc' },
        select: { id: true, userId: true, visitId: true, building: { select: { lockOpenSeconds: true } } },
      });
      if (!event) return;
      const { count } = await this.prisma.doorOpenEvent.updateMany({
        where: { id: event.id, confirmed: false },
        data: { confirmed: true },
      });
      if (!count) return;
      this.emit({
        eventId: event.id,
        buildingId,
        userId: event.userId ?? '',
        visitId: event.visitId,
        seconds: event.building.lockOpenSeconds,
        confirmed: true,
      });
    } catch (err) {
      this.logger.error(`No se pudo confirmar la apertura: ${(err as Error).message}`);
    }
  }

  private emit(e: DoorOpened) {
    for (const l of this.listeners) l(e);
  }
}
