import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import webpush, { WebPushError } from 'web-push';
import { PrismaService } from '../prisma/prisma.service';

/** Lo que recibe el service worker (`apps/web/public/sw.js`). */
export type PushPayload =
  | { kind: 'call'; visitId: string; unitLabel: string; type: string; text?: string; url: string }
  | { kind: 'call-ended'; visitId: string; status: string }
  | { kind: 'message'; messageId: string; unitLabel: string; text: string; url: string }
  | { kind: 'guest'; passId: string; guestName: string; unitLabel: string; url: string };

/**
 * Web Push con VAPID (Módulo 03). Avisa al residente aunque tenga la app cerrada.
 * Sin claves VAPID configuradas no manda nada (y lo avisa una vez en el log).
 */
@Injectable()
export class PushService implements OnModuleInit {
  private readonly logger = new Logger('Push');
  private publicKey: string | null = null;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  onModuleInit() {
    const publicKey = this.config.get<string>('VAPID_PUBLIC_KEY');
    const privateKey = this.config.get<string>('VAPID_PRIVATE_KEY');
    const subject = this.config.get<string>('VAPID_SUBJECT') || 'mailto:admin@portero.local';
    if (!publicKey || !privateKey) {
      this.logger.warn('VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY vacías: las notificaciones push están desactivadas');
      return;
    }
    webpush.setVapidDetails(subject, publicKey, privateKey);
    this.publicKey = publicKey;
  }

  get vapidPublicKey() {
    return this.publicKey;
  }

  async subscribe(userId: string, sub: { endpoint: string; p256dh: string; auth: string }) {
    // El endpoint es único por navegador: si otra cuenta lo usaba en este equipo, pasa a esta
    await this.prisma.pushSubscription.upsert({
      where: { endpoint: sub.endpoint },
      update: { userId, p256dh: sub.p256dh, auth: sub.auth },
      create: { userId, ...sub },
    });
  }

  async unsubscribe(userId: string, endpoint: string) {
    await this.prisma.pushSubscription.deleteMany({ where: { userId, endpoint } });
  }

  /** Manda a todos los dispositivos de los residentes activos de la unidad. No tira errores. */
  async sendToUnit(unitId: string, payload: PushPayload, opts: { urgent?: boolean; ttlSeconds?: number } = {}) {
    if (!this.publicKey) return;
    try {
      const subs = await this.prisma.pushSubscription.findMany({
        where: { user: { active: true, memberships: { some: { unitId } } } },
      });
      await Promise.all(subs.map((s) => this.sendOne(s, payload, opts)));
    } catch (err) {
      this.logger.error(`No se pudo notificar a la unidad ${unitId}: ${(err as Error).message}`);
    }
  }

  private async sendOne(
    sub: { id: string; endpoint: string; p256dh: string; auth: string },
    payload: PushPayload,
    opts: { urgent?: boolean; ttlSeconds?: number },
  ) {
    try {
      await webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        JSON.stringify(payload),
        { TTL: opts.ttlSeconds ?? 60, urgency: opts.urgent ? 'high' : 'normal', timeout: 5000 },
      );
    } catch (err) {
      // 404/410: el navegador dio de baja la suscripción → se borra
      if (err instanceof WebPushError && (err.statusCode === 404 || err.statusCode === 410)) {
        await this.prisma.pushSubscription.delete({ where: { id: sub.id } }).catch(() => undefined);
      } else {
        this.logger.warn(`Push falló (${(err as Error).message})`);
      }
    }
  }
}
