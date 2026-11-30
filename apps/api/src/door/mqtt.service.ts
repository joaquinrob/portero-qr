import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import mqtt, { MqttClient } from 'mqtt';

type Handler = (topic: string, payload: unknown) => void;

/**
 * Cliente MQTT de la API (CONTRATO.md §8). Se conecta a Mosquitto al arrancar y reintenta solo
 * si el broker se cae; mientras tanto `connected` es false y las aperturas devuelven 503.
 */
@Injectable()
export class MqttService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('MQTT');
  private client?: MqttClient;
  private readonly subscribed = new Set<string>();
  private readonly handlers: Handler[] = [];

  constructor(private readonly config: ConfigService) {}

  onModuleInit() {
    const url = this.config.get<string>('MQTT_URL') || 'mqtt://localhost:1883';
    this.client = mqtt.connect(url, {
      clientId: `portero-api-${process.pid}-${Math.random().toString(16).slice(2, 8)}`,
      username: this.config.get<string>('MQTT_USERNAME') || undefined,
      password: this.config.get<string>('MQTT_PASSWORD') || undefined,
      reconnectPeriod: 3000,
      connectTimeout: 5000,
      // Las suscripciones se rehacen solas al reconectar
      resubscribe: true,
    });
    let warned = false;
    this.client.on('connect', () => {
      warned = false;
      this.logger.log(`Conectado a ${url}`);
    });
    this.client.on('error', (err) => {
      if (!warned) this.logger.warn(`Sin conexión con el broker (${url}): ${err.message}`);
      warned = true;
    });
    this.client.on('message', (topic, buf) => {
      let payload: unknown;
      try {
        payload = JSON.parse(buf.toString('utf8'));
      } catch {
        return; // mensajes que no son JSON se ignoran
      }
      for (const h of this.handlers) h(topic, payload);
    });
  }

  async onModuleDestroy() {
    await this.client?.endAsync(true).catch(() => undefined);
  }

  get connected() {
    return !!this.client?.connected;
  }

  onMessage(handler: Handler) {
    this.handlers.push(handler);
  }

  subscribe(topic: string) {
    if (!this.client || this.subscribed.has(topic)) return;
    this.subscribed.add(topic);
    this.client.subscribe(topic, { qos: 1 }, (err) => {
      if (err) {
        this.subscribed.delete(topic);
        this.logger.warn(`No se pudo suscribir a ${topic}: ${err.message}`);
      }
    });
  }

  unsubscribe(topic: string) {
    if (!this.client || !this.subscribed.delete(topic)) return;
    this.client.unsubscribe(topic);
  }

  /** QoS 1: el broker confirma que recibió la orden. No se retiene (una orden vieja no abre la puerta). */
  async publish(topic: string, payload: unknown) {
    if (!this.client?.connected) throw new Error('Sin conexión con el broker MQTT');
    await this.client.publishAsync(topic, JSON.stringify(payload), { qos: 1, retain: false });
  }
}
