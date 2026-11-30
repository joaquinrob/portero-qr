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

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export type DisplayMode = 'NAME' | 'ALIAS' | 'UNIT_ONLY';
export type CallKind = 'VOICE' | 'VIDEO' | 'RING';
export type VisitStatus = 'RINGING' | 'ANSWERED' | 'MISSED' | 'REJECTED' | 'CANCELLED';
export type PassStatus = 'ACTIVE' | 'UPCOMING' | 'EXPIRED' | 'USED' | 'REVOKED';
export type ReportStatus = 'OPEN' | 'REVIEWED' | 'DISMISSED';

export const CALL_TYPE_LABEL: Record<CallKind, string> = { VOICE: 'Voz', VIDEO: 'Video', RING: 'Timbre' };
export const VISIT_STATUS_LABEL: Record<VisitStatus, string> = {
  RINGING: 'Sonando',
  ANSWERED: 'Atendida',
  MISSED: 'Perdida',
  REJECTED: 'Rechazada',
  CANCELLED: 'Cancelada',
};
export const VISIT_STATUS_BADGE: Record<VisitStatus, string> = {
  RINGING: 'warn',
  ANSWERED: 'ok',
  MISSED: 'danger',
  REJECTED: '',
  CANCELLED: '',
};
export const PASS_STATUS_LABEL: Record<PassStatus, string> = {
  ACTIVE: 'Vigente',
  UPCOMING: 'Próximo',
  EXPIRED: 'Vencido',
  USED: 'Usado',
  REVOKED: 'Anulado',
};
export const PASS_STATUS_BADGE: Record<PassStatus, string> = {
  ACTIVE: 'ok',
  UPCOMING: 'warn',
  EXPIRED: '',
  USED: '',
  REVOKED: 'danger',
};
export const REPORT_STATUS_LABEL: Record<ReportStatus, string> = {
  OPEN: 'Abierto',
  REVIEWED: 'Revisado',
  DISMISSED: 'Descartado',
};

// ───────────── Módulo 02 · Portero ─────────────

export interface PublicBuilding {
  id: string;
  name: string;
  address: string;
  radiusMeters: number;
}

export interface PublicUnit {
  id: string;
  label: string;
  displayText: string | null;
  dnd: boolean;
  hasResidents: boolean;
}

/** Motivos por los que `POST /public/validate` responde 403. */
export type ValidateReason = 'FUERA_DE_RADIO' | 'DISPOSITIVO_BLOQUEADO' | 'LIMITE_DE_LLAMADAS' | 'QR_INVALIDO';

// ───────────── Módulo 04 · Mi unidad ─────────────

export interface MyUnit {
  id: string;
  floor: string;
  number: string;
  label: string;
  displayMode: DisplayMode;
  displayName: string | null;
  alias: string | null;
  displayText: string | null;
  dndEnabled: boolean;
  dndStart: string | null;
  dndEnd: string | null;
  dndActive: boolean;
  myRole?: MemberRole;
  building?: { name: string; address: string };
}

export interface UnitMembers {
  unitId: string;
  canManage: boolean;
  members: {
    role: MemberRole;
    createdAt: string;
    isMe: boolean;
    user: { id: string; name: string; email: string; active: boolean; lastLoginAt: string | null };
  }[];
  invitations: PendingInvitation[];
}

// ───────────── Módulo 05 · Invitados ─────────────

export interface GuestPass {
  id: string;
  unitId: string;
  unitLabel: string;
  guestName: string;
  code: string;
  validFrom: string;
  validTo: string;
  usedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  status: PassStatus;
  createdBy: { id: string; name: string } | null;
}

// ───────────── Módulo 06 · Historial ─────────────

export interface VisitMessage {
  id: string;
  kind: 'QUICK_REPLY' | 'LEFT_MESSAGE' | 'RING_TEXT';
  sender: 'VISITOR' | 'RESIDENT';
  text: string;
  createdAt: string;
  readAt: string | null;
}

export interface Visit {
  id: string;
  unitId: string;
  unitLabel: string;
  type: CallKind;
  status: VisitStatus;
  startedAt: string;
  answeredAt: string | null;
  endedAt: string | null;
  doorOpened: boolean;
  distanceMeters: number | null;
  answeredBy: { name: string } | null;
  messages: VisitMessage[];
}

export interface ResidentVisit extends Visit {
  reported: boolean;
}

export interface AdminVisit extends Visit {
  deviceId: string;
  reports: number;
  deviceBlocked: boolean;
}

export interface AdminVisitDetail extends Visit {
  deviceId: string;
  latitude: number | null;
  longitude: number | null;
  device: { id: string; userAgent: string | null; createdAt: string; lastSeenAt: string };
  doorEvents: { id: string; source: string; confirmed: boolean; createdAt: string }[];
  reports: { id: string; reason: string; status: ReportStatus; createdAt: string; reportedBy: { name: string } | null }[];
  deviceVisits: number;
  deviceBlock: { id: string; reason: string; expiresAt: string | null; createdAt: string } | null;
}

export interface LeftMessageItem {
  id: string;
  unitId: string;
  unitLabel: string;
  visitId: string | null;
  text: string;
  createdAt: string;
  readAt: string | null;
}

// ───────────── Módulo 08 · Seguridad ─────────────

export interface DeviceBlock {
  id: string;
  deviceId: string;
  reason: string;
  createdAt: string;
  expiresAt: string | null;
  device: { id: string; userAgent: string | null; lastSeenAt: string };
  createdBy: { name: string } | null;
  building: { id: string; name: string };
  visits?: number;
}

export interface AbuseReport {
  id: string;
  reason: string;
  status: ReportStatus;
  createdAt: string;
  reviewedAt: string | null;
  deviceId: string | null;
  building: { id: string; name: string };
  reportedBy: { name: string } | null;
  reviewedBy: { name: string } | null;
  visit: { id: string; type: CallKind; status: VisitStatus; startedAt: string; unitLabel: string } | null;
  deviceBlocked: boolean;
  deviceReports: number;
}

/** "PB A", "3° B" (igual que `unitLabel` de la API). */
export function unitText(u: { floor: string; number: string }) {
  return `${/^\d+$/.test(u.floor) ? `${u.floor}°` : u.floor} ${u.number}`;
}

/** Identificador corto y navegador del dispositivo del visitante, para mostrar en tablas. */
export function deviceLabel(deviceId: string, userAgent?: string | null) {
  const short = deviceId.slice(0, 8);
  if (!userAgent) return short;
  const os = /Android/i.test(userAgent)
    ? 'Android'
    : /iPhone|iPad|iOS/i.test(userAgent)
      ? 'iPhone'
      : /Windows/i.test(userAgent)
        ? 'Windows'
        : /Mac OS/i.test(userAgent)
          ? 'Mac'
          : /Linux/i.test(userAgent)
            ? 'Linux'
            : null;
  return os ? `${short} · ${os}` : short;
}

/** "2026-11-29T15:30" para un <input type="datetime-local"> en la hora del navegador. */
export function toLocalInput(iso: string | Date) {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatDate(iso: string | null | undefined, withTime = true) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('es-AR', {
    timeZone: 'America/Argentina/Buenos_Aires',
    dateStyle: 'short',
    ...(withTime ? { timeStyle: 'short' } : {}),
  });
}
