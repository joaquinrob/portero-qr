// Puertas del edificio (Módulo 03 · JM): tipos y textos de /admin/doors y /doors.

export type DoorLockState = 'OPEN' | 'CLOSED';
export type DoorOpenSource = 'RESIDENT_CALL' | 'RESIDENT_APP' | 'GUEST_PASS' | 'ADMIN';
export type DoorSortField = 'name' | 'createdAt' | 'openSeconds' | 'lastSeenAt';

export interface Door {
  id: string;
  buildingId: string;
  name: string;
  location: string | null;
  mqttTopic: string;
  openSeconds: number;
  isMain: boolean;
  active: boolean;
  lastState: DoorLockState | null;
  lastSeenAt: string | null;
  createdAt: string;
  updatedAt: string;
  opens30d: number;
  lastOpenedAt: string | null;
}

export interface DoorDetail extends Door {
  stats: { total: number; confirmed: number; last30Days: number; bySource: Record<DoorOpenSource, number> };
  recentOpens: {
    id: string;
    source: DoorOpenSource;
    confirmed: boolean;
    createdAt: string;
    user: { id: string; name: string } | null;
    visit: { id: string; unitLabel: string } | null;
  }[];
}

/** Lo que ve el residente en GET /doors. */
export interface ResidentDoor {
  id: string;
  name: string;
  isMain: boolean;
  openSeconds: number;
}

export const DOOR_SOURCE_LABEL: Record<DoorOpenSource, string> = {
  RESIDENT_CALL: 'Llamada',
  RESIDENT_APP: 'App del residente',
  GUEST_PASS: 'Pase de invitado',
  ADMIN: 'Administración',
};

export const DOOR_STATE_LABEL: Record<DoorLockState, string> = { OPEN: 'Abierta', CLOSED: 'Cerrada' };

export const simulatorUrl = (topic: string) => `/simulador/cerradura?topic=${encodeURIComponent(topic)}`;
