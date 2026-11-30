import { Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { CallType, Message, MessageKind, MessageSender, VisitStatus } from '@prisma/client';
import type { Namespace, Socket } from 'socket.io';
import { unitLabel } from '../common/unit-label';
import { DoorError, DoorOpened, DoorService } from '../door/door.service';
import { PrismaService } from '../prisma/prisma.service';
import { PushService } from '../push/push.service';
import { AccessPolicyService } from '../security/access-policy.service';
import { SocketAuthService, SocketPeer } from './socket-auth.service';

/** Si nadie atiende en este tiempo, la visita queda MISSED (CONTRATO.md §7). */
export const RING_TIMEOUT_MS = 30_000;
const MAX_TEXT = 280;
const MAX_SIGNAL_BYTES = 64 * 1024;

/** Llamada en curso. Vive en memoria: con una sola instancia de la API alcanza. */
interface LiveCall {
  visitId: string;
  buildingId: string;
  unitId: string;
  type: CallType;
  /** Lo que se manda en `call:incoming` (también a quien se conecta mientras suena). */
  incoming: IncomingPayload;
  visitorSocketId: string;
  residentSocketId?: string;
  /** Un residente está atendiendo: el timeout y el rechazo ya no la cierran. */
  claimed?: boolean;
  timer?: NodeJS.Timeout;
}

interface IncomingPayload {
  visitId: string;
  unitLabel: string;
  type: CallType;
  text?: string;
  startedAt: string;
}

type Ack<T = { ok: true }> = T | { error: string };

class CallError extends Error {}

const room = {
  unit: (id: string) => `unit:${id}`,
  visit: (id: string) => `visit:${id}`,
  building: (id: string) => `building:${id}`,
  user: (id: string) => `user:${id}`,
  device: (id: string) => `device:${id}`,
};

function corsOrigins() {
  return (process.env.CORS_ORIGIN ?? 'http://localhost:3000').split(',').map((o) => o.trim());
}

function peerOf(socket: Socket): SocketPeer {
  return socket.data.peer as SocketPeer;
}

function readVisitId(body: unknown): string {
  const visitId = (body as { visitId?: unknown } | null)?.visitId;
  if (typeof visitId !== 'string' || !visitId) throw new CallError('Falta la visita');
  return visitId;
}

function readText(value: unknown, required: boolean): string | undefined {
  if (value === undefined || value === null || value === '') {
    if (required) throw new CallError('El mensaje está vacío');
    return undefined;
  }
  if (typeof value !== 'string') throw new CallError('El mensaje no es válido');
  const text = value.trim();
  if (!text && required) throw new CallError('El mensaje está vacío');
  if (text.length > MAX_TEXT) throw new CallError(`El mensaje puede tener hasta ${MAX_TEXT} caracteres`);
  return text || undefined;
}

/**
 * Señalización de llamadas (Módulo 03) sobre Socket.IO, namespace `/calls`.
 *
 * Flujo: el visitante emite `call:start` → los residentes de la unidad reciben `call:incoming` →
 * el primero que manda `call:accept` queda en la sala `visit:{id}` con el visitante → el visitante
 * manda la oferta WebRTC y el server reenvía offer/answer/ice solo entre esos dos sockets.
 */
@WebSocketGateway({
  namespace: '/calls',
  cors: {
    // Se evalúa en cada conexión: process.env ya está cargado por ConfigModule
    origin: (origin: string | undefined, cb: (err: Error | null, ok?: boolean) => void) =>
      cb(null, !origin || corsOrigins().includes(origin)),
    credentials: true,
  },
  maxHttpBufferSize: MAX_SIGNAL_BYTES,
})
export class CallsGateway implements OnGatewayConnection, OnGatewayDisconnect, OnModuleInit, OnModuleDestroy {
  @WebSocketServer() private server!: Namespace;

  private readonly logger = new Logger('Calls');
  private readonly calls = new Map<string, LiveCall>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: SocketAuthService,
    private readonly push: PushService,
    private readonly policy: AccessPolicyService,
    private readonly door: DoorService,
  ) {}

  /** Al arrancar no hay llamadas vivas: cierra las que quedaron abiertas si la API se reinició. */
  async onModuleInit() {
    this.door.onOpened((e) => void this.notifyDoorOpened(e));
    const now = new Date();
    const stale = await this.prisma.visit.updateMany({
      where: { status: VisitStatus.RINGING },
      data: { status: VisitStatus.MISSED, endedAt: now },
    });
    await this.prisma.visit.updateMany({
      where: { status: VisitStatus.ANSWERED, endedAt: null },
      data: { endedAt: now },
    });
    if (stale.count) this.logger.log(`${stale.count} visitas sin atender marcadas como perdidas`);
  }

  onModuleDestroy() {
    for (const call of this.calls.values()) clearTimeout(call.timer);
  }

  // ─────────────────────────── Conexión ───────────────────────────

  async handleConnection(socket: Socket) {
    try {
      const peer = await this.auth.authenticate(socket.handshake.auth?.token);
      socket.data.peer = peer;
      socket.join(room.building(peer.buildingId));
      if (peer.kind === 'resident') {
        socket.join(room.user(peer.userId));
        for (const unitId of peer.unitIds) socket.join(room.unit(unitId));
      } else {
        socket.join(room.device(peer.deviceId));
      }
      socket.emit('ready', { kind: peer.kind });
      // Si abrió la app desde la notificación, la llamada todavía puede estar sonando
      if (peer.kind === 'resident') {
        for (const call of this.calls.values()) {
          if (!call.claimed && peer.unitIds.includes(call.unitId)) socket.emit('call:incoming', call.incoming);
        }
      }
    } catch (err) {
      socket.emit('auth:error', { message: (err as Error).message });
      socket.disconnect(true);
    }
  }

  async handleDisconnect(socket: Socket) {
    for (const call of [...this.calls.values()]) {
      if (call.visitorSocketId === socket.id) {
        await this.finish(call, call.residentSocketId ? VisitStatus.ANSWERED : VisitStatus.CANCELLED);
      } else if (call.residentSocketId === socket.id) {
        await this.finish(call, VisitStatus.ANSWERED);
      }
    }
  }

  // ─────────────────────────── Visitante ───────────────────────────

  @SubscribeMessage('call:start')
  start(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown): Promise<Ack<{ visitId: string }>> {
    return this.handle(async () => {
      const peer = peerOf(socket);
      if (peer?.kind !== 'visitor') throw new CallError('Solo el visitante puede iniciar una llamada');

      const { unitId, type, text } = (body ?? {}) as { unitId?: unknown; type?: unknown; text?: unknown };
      if (typeof unitId !== 'string' || !unitId) throw new CallError('Elegí una unidad');
      if (typeof type !== 'string' || !(type in CallType)) throw new CallError('Tipo de llamada no válido');
      const ringText = readText(text, false);

      if ([...this.calls.values()].some((c) => c.visitorSocketId === socket.id)) {
        throw new CallError('Ya tenés una llamada en curso');
      }

      const unit = await this.prisma.unit.findFirst({
        where: { id: unitId, buildingId: peer.buildingId, building: { active: true } },
        select: { id: true, floor: true, number: true },
      });
      if (!unit) throw new CallError('La unidad no existe en este edificio');

      // Bloqueo, límite por hora y "no molestar" en cada llamada, no solo al validar
      const denial = await this.policy.checkCall(peer.deviceId, peer.buildingId, unit.id);
      if (denial) throw new CallError(denial.message);

      const userAgent = socket.handshake.headers['user-agent']?.slice(0, 300) ?? null;
      await this.prisma.device.upsert({
        where: { id: peer.deviceId },
        update: { lastSeenAt: new Date(), userAgent },
        create: { id: peer.deviceId, userAgent },
      });

      const visit = await this.prisma.visit.create({
        data: {
          buildingId: peer.buildingId,
          unitId: unit.id,
          deviceId: peer.deviceId,
          type: type as CallType,
          latitude: peer.location?.latitude,
          longitude: peer.location?.longitude,
          distanceMeters: peer.location?.distanceMeters,
        },
      });
      if (ringText) {
        await this.prisma.message.create({
          data: {
            unitId: unit.id,
            visitId: visit.id,
            kind: MessageKind.RING_TEXT,
            sender: MessageSender.VISITOR,
            text: ringText,
          },
        });
      }

      const incoming: IncomingPayload = {
        visitId: visit.id,
        unitLabel: unitLabel(unit),
        type: visit.type,
        text: ringText,
        startedAt: visit.startedAt.toISOString(),
      };
      const call: LiveCall = {
        visitId: visit.id,
        buildingId: peer.buildingId,
        unitId: unit.id,
        type: visit.type,
        incoming,
        visitorSocketId: socket.id,
      };
      call.timer = setTimeout(() => {
        if (!call.claimed) void this.finish(call, VisitStatus.MISSED);
      }, RING_TIMEOUT_MS);
      this.calls.set(visit.id, call);
      socket.join(room.visit(visit.id));

      this.server.to(room.unit(unit.id)).emit('call:incoming', incoming);
      // Push para los teléfonos con la app cerrada. TTL = lo que dura el timbre: después no sirve.
      void this.push.sendToUnit(
        unit.id,
        { kind: 'call', ...incoming, url: `/residente?llamada=${visit.id}` },
        { urgent: true, ttlSeconds: RING_TIMEOUT_MS / 1000 },
      );
      return { visitId: visit.id };
    });
  }

  @SubscribeMessage('call:cancel')
  cancel(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown): Promise<Ack> {
    return this.handle(async () => {
      const call = this.liveCall(readVisitId(body));
      if (call.visitorSocketId !== socket.id) throw new CallError('No podés cancelar esta llamada');
      await this.finish(call, call.residentSocketId ? VisitStatus.ANSWERED : VisitStatus.CANCELLED);
      return { ok: true as const };
    });
  }

  // ─────────────────────────── Residente ───────────────────────────

  @SubscribeMessage('call:accept')
  accept(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown): Promise<Ack> {
    return this.handle(async () => {
      const call = this.liveCall(readVisitId(body));
      const peer = await this.requireMember(socket, call);
      // Se marca antes de cualquier await: si dos residentes atienden a la vez, solo uno gana
      if (call.claimed) throw new CallError('La llamada ya fue atendida');
      call.claimed = true;

      try {
        await this.prisma.visit.update({
          where: { id: call.visitId },
          data: { status: VisitStatus.ANSWERED, answeredAt: new Date(), answeredById: peer.userId },
        });
      } catch (err) {
        call.claimed = false;
        throw err;
      }
      if (this.calls.get(call.visitId) !== call) throw new CallError('La llamada ya terminó');

      clearTimeout(call.timer);
      call.timer = undefined;
      call.residentSocketId = socket.id;
      socket.join(room.visit(call.visitId));

      const payload = { visitId: call.visitId, answeredBy: { name: peer.name } };
      // También a la unidad, para que dejen de sonar los otros teléfonos de la casa
      this.server.to(room.visit(call.visitId)).to(room.unit(call.unitId)).emit('call:accepted', payload);
      return { ok: true as const };
    });
  }

  @SubscribeMessage('call:reject')
  reject(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown): Promise<Ack> {
    return this.handle(async () => {
      const call = this.liveCall(readVisitId(body));
      await this.requireMember(socket, call);
      if (call.claimed) throw new CallError('La llamada ya fue atendida');
      await this.finish(call, VisitStatus.REJECTED);
      return { ok: true as const };
    });
  }

  @SubscribeMessage('message:quick')
  quickMessage(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown): Promise<Ack> {
    return this.handle(async () => {
      const call = this.liveCall(readVisitId(body));
      await this.requireMember(socket, call);
      const text = readText((body as { text?: unknown }).text, true)!;
      const message = await this.prisma.message.create({
        data: {
          unitId: call.unitId,
          visitId: call.visitId,
          kind: MessageKind.QUICK_REPLY,
          sender: MessageSender.RESIDENT,
          text,
        },
      });
      this.server.to(call.visitorSocketId).emit('message:quick', {
        visitId: call.visitId,
        text,
        createdAt: message.createdAt.toISOString(),
      });
      return { ok: true as const };
    });
  }

  // ─────────────────────────── Ambos ───────────────────────────

  @SubscribeMessage('call:end')
  end(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown): Promise<Ack> {
    return this.handle(async () => {
      const call = this.liveCall(readVisitId(body));
      const isVisitor = call.visitorSocketId === socket.id;
      const isResident = call.residentSocketId === socket.id;
      if (!isVisitor && !isResident) throw new CallError('No participás de esta llamada');
      await this.finish(call, VisitStatus.ANSWERED);
      return { ok: true as const };
    });
  }

  @SubscribeMessage('webrtc:offer')
  offer(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown) {
    return this.relay(socket, 'webrtc:offer', body, 'sdp');
  }

  @SubscribeMessage('webrtc:answer')
  answer(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown) {
    return this.relay(socket, 'webrtc:answer', body, 'sdp');
  }

  @SubscribeMessage('webrtc:ice')
  ice(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown) {
    return this.relay(socket, 'webrtc:ice', body, 'candidate');
  }

  // ─────────────────────────── Puerta ───────────────────────────

  /** Abrir la puerta durante la llamada (o hasta 2 min después de cortar). Ver DoorService. */
  @SubscribeMessage('door:open')
  openDoor(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown): Promise<Ack<{ eventId: string; doorId: string; doorName: string; seconds: number }>> {
    return this.handle(async () => {
      const peer = peerOf(socket);
      if (peer?.kind !== 'resident') throw new CallError('Solo los residentes pueden abrir la puerta');
      try {
        const doorId = (body as { doorId?: unknown }).doorId;
        const opened = await this.door.open(peer.userId, {
          visitId: readVisitId(body),
          doorId: typeof doorId === 'string' && doorId ? doorId : null,
        });
        return { eventId: opened.eventId, doorId: opened.doorId, doorName: opened.doorName, seconds: opened.seconds };
      } catch (err) {
        if (err instanceof DoorError) throw new CallError(err.message);
        throw err;
      }
    });
  }

  /** `door:opened` al residente que abrió y, si fue por una visita, al visitante (aunque ya haya cortado). */
  private async notifyDoorOpened(e: DoorOpened) {
    const payload = {
      visitId: e.visitId,
      eventId: e.eventId,
      doorId: e.doorId,
      doorName: e.doorName,
      seconds: e.seconds,
      confirmed: e.confirmed,
    };
    let target = this.server.to(room.user(e.userId));
    if (e.visitId) {
      const live = this.calls.get(e.visitId);
      if (live) {
        target = target.to(live.visitorSocketId);
      } else {
        const visit = await this.prisma.visit.findUnique({ where: { id: e.visitId }, select: { deviceId: true } });
        if (visit?.deviceId) target = target.to(room.device(visit.deviceId));
      }
    }
    target.emit('door:opened', payload);
  }

  // ─────────────────────────── Internos ───────────────────────────

  /** Reenvía la señalización WebRTC al otro participante, solo con la llamada ya atendida. */
  private relay(socket: Socket, event: string, body: unknown, field: 'sdp' | 'candidate'): Promise<Ack> {
    return this.handle(async () => {
      const call = this.liveCall(readVisitId(body));
      const other =
        call.visitorSocketId === socket.id
          ? call.residentSocketId
          : call.residentSocketId === socket.id
            ? call.visitorSocketId
            : undefined;
      if (!call.residentSocketId) throw new CallError('La llamada todavía no fue atendida');
      if (!other) throw new CallError('No participás de esta llamada');
      const value = (body as Record<string, unknown>)[field];
      if (value === undefined) throw new CallError('Señal incompleta');
      this.server.to(other).emit(event, { visitId: call.visitId, [field]: value });
      return { ok: true as const };
    });
  }

  private liveCall(visitId: string): LiveCall {
    const call = this.calls.get(visitId);
    if (!call) throw new CallError('La llamada ya terminó');
    return call;
  }

  /** El socket es de un residente que sigue siendo miembro de la unidad llamada. */
  private async requireMember(socket: Socket, call: LiveCall) {
    const peer = peerOf(socket);
    if (peer?.kind !== 'resident') throw new CallError('Solo los residentes de la unidad pueden atender');
    const member = await this.prisma.unitMember.findUnique({
      where: { unitId_userId: { unitId: call.unitId, userId: peer.userId } },
      select: { id: true },
    });
    if (!member) throw new CallError('No sos residente de esta unidad');
    return peer;
  }

  /**
   * Cierra la llamada una sola vez, sin importar quién llegue primero (timeout, cortar, desconexión).
   * `status` es el estado final si todavía sonaba; una llamada atendida queda ANSWERED.
   */
  private async finish(call: LiveCall, status: VisitStatus) {
    if (this.calls.get(call.visitId) !== call) return;
    this.calls.delete(call.visitId);
    clearTimeout(call.timer);

    const finalStatus = call.claimed ? VisitStatus.ANSWERED : status;
    try {
      await this.prisma.visit.updateMany({
        where: { id: call.visitId, endedAt: null },
        data: { status: finalStatus, endedAt: new Date() },
      });
    } catch (err) {
      this.logger.error(`No se pudo cerrar la visita ${call.visitId}: ${(err as Error).message}`);
    }

    this.server
      .to(room.visit(call.visitId))
      .to(room.unit(call.unitId))
      .emit('call:ended', { visitId: call.visitId, status: finalStatus });
    this.server.in(room.visit(call.visitId)).socketsLeave(room.visit(call.visitId));
    // Saca la notificación de "llamada entrante" de los teléfonos que no atendieron
    void this.push.sendToUnit(call.unitId, { kind: 'call-ended', visitId: call.visitId, status: finalStatus }, { ttlSeconds: 60 });
  }

  /** Mensaje que dejó un visitante (POST /public/messages): aviso en vivo + push. */
  notifyLeftMessage(message: Message, label: string) {
    this.server.to(room.unit(message.unitId)).emit('message:left', { ...message, unitLabel: label });
    void this.push.sendToUnit(
      message.unitId,
      { kind: 'message', messageId: message.id, unitLabel: label, text: message.text, url: '/residente' },
      { ttlSeconds: 24 * 60 * 60 },
    );
  }

  /** La visita sigue sonando o en curso (no se puede dejar mensaje todavía). */
  isLive(visitId: string) {
    return this.calls.has(visitId);
  }

  /** Los errores esperables vuelven en el ack como `{ error }`; los otros se loguean. */
  private async handle<T>(fn: () => Promise<T>): Promise<T | { error: string }> {
    try {
      return await fn();
    } catch (err) {
      if (err instanceof CallError) return { error: err.message };
      this.logger.error((err as Error).stack ?? String(err));
      return { error: 'Ocurrió un error inesperado' };
    }
  }
}
