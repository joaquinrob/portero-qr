// Conexión al namespace /calls de Socket.IO (CONTRATO.md §7) y tipos de sus eventos.

import { io, Socket } from 'socket.io-client';
import { api } from '../api';

export type CallType = 'VOICE' | 'VIDEO' | 'RING';
export type VisitStatus = 'RINGING' | 'ANSWERED' | 'MISSED' | 'REJECTED' | 'CANCELLED';

export interface IncomingCall {
  visitId: string;
  unitLabel: string;
  type: CallType;
  text?: string;
  startedAt: string;
}

export interface CallAccepted {
  visitId: string;
  answeredBy: { name: string };
}

export interface CallEnded {
  visitId: string;
  status: VisitStatus;
}

export interface QuickMessage {
  visitId: string;
  text: string;
  createdAt: string;
}

/** `message:left`: el `Message` guardado más la etiqueta de la unidad. */
export interface LeftMessage {
  id: string;
  unitId: string;
  visitId: string | null;
  text: string;
  createdAt: string;
  unitLabel: string;
}

/** Respuestas rápidas que el residente le manda al visitante. */
export const QUICK_REPLIES = ['Ya bajo', 'Dejalo en la puerta', 'Esperá un momento', 'No estoy, volvé más tarde'];

const BASE = process.env.NEXT_PUBLIC_API_URL ?? '';

/** Abre el socket con el JWT del residente o el visitorToken. */
export function connectCalls(token: string): Socket {
  return io(`${BASE}/calls`, {
    auth: { token },
    // Primero WebSocket; si un proxy no lo deja pasar, Socket.IO cae a long-polling
    transports: ['websocket', 'polling'],
  });
}

/** Emite un evento y espera el ack del server. Tira Error con el mensaje en español si falla. */
export async function emitAck<T = { ok: true }>(socket: Socket, event: string, payload: unknown): Promise<T> {
  const res = (await socket.timeout(10_000).emitWithAck(event, payload).catch(() => {
    throw new Error('No hay conexión con el servidor');
  })) as T | { error: string };
  if (res && typeof res === 'object' && 'error' in res) throw new Error(res.error);
  return res as T;
}

export async function fetchIceServers(token: string): Promise<RTCIceServer[]> {
  try {
    const { iceServers } = await api<{ iceServers: RTCIceServer[] }>('/calls/ice-servers', { token });
    return iceServers;
  } catch {
    return [{ urls: 'stun:stun.l.google.com:19302' }];
  }
}

/** Texto para mostrar cómo terminó una visita. */
export function endedText(status: VisitStatus) {
  switch (status) {
    case 'ANSWERED':
      return 'La llamada terminó';
    case 'MISSED':
      return 'Nadie atendió';
    case 'REJECTED':
      return 'La llamada fue rechazada';
    case 'CANCELLED':
      return 'La llamada se canceló';
    default:
      return 'La llamada terminó';
  }
}

/** `door:opened`: primero con `confirmed: false` (salió la orden), después `true` si la cerradura responde. */
export interface DoorOpened {
  visitId: string | null;
  eventId: string;
  doorId: string;
  doorName: string;
  seconds: number;
  confirmed: boolean;
}

/** El socket del residente reenvía `door:opened` por acá, para el botón de la pantalla de inicio. */
export const DOOR_OPENED_EVENT = 'portero:door-opened';
