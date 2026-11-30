// Tipos de las respuestas de la API que usa la web (ver CONTRATO.md).

export type LockType = 'NONE' | 'MQTT_RELAY';
export type MemberRole = 'TITULAR' | 'CONVIVIENTE';

export interface Building {
  id: string;
  name: string;
  address: string;
  active: boolean;
  latitude: number | null;
  longitude: number | null;
  radiusMeters: number;
  qrVersion: number;
  qrRegeneratedAt: string;
  lockType: LockType;
  lockOpenSeconds: number;
  mqttTopic: string | null;
  mqttTopicEffective: string;
  callLimitPerHour: number;
  createdAt: string;
}

export interface BuildingOverview extends Building {
  stats: { units: number; residents: number; pendingInvitations: number; visits30d: number; missed30d: number };
  setup: { hasLocation: boolean; hasUnits: boolean; hasResidents: boolean };
}

export interface PendingInvitation {
  id: string;
  email: string;
  name: string;
  memberRole: MemberRole | null;
  expiresAt: string;
  createdAt: string;
}

/** Listado paginado de la API. */
export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface Unit {
  id: string;
  floor: string;
  number: string;
  label: string;
  displayMode: 'NAME' | 'ALIAS' | 'UNIT_ONLY';
  displayName: string | null;
  alias: string | null;
  members: {
    role: MemberRole;
    user: { id: string; name: string; email: string; active: boolean; lastLoginAt: string | null };
  }[];
  invitations: PendingInvitation[];
}

export interface QrPoster {
  url: string;
  token: string;
  qrVersion: number;
  regeneratedAt: string;
  svg: string;
}

export interface Announcement {
  id: string;
  title: string;
  body: string;
  createdAt: string;
  author: { name: string } | null;
}

export function formatDate(iso: string | null | undefined, withTime = true) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('es-AR', {
    timeZone: 'America/Argentina/Buenos_Aires',
    dateStyle: 'short',
    ...(withTime ? { timeStyle: 'short' } : {}),
  });
}
