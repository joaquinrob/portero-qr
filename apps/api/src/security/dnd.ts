export const BUILDING_TIME_ZONE = 'America/Argentina/Buenos_Aires';

export interface DndSettings {
  dndEnabled: boolean;
  dndStart: string | null;
  dndEnd: string | null;
}

/** "HH:mm" → minutos desde la medianoche. */
export function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

/** Hora local del edificio en minutos desde la medianoche. */
export function localMinutes(date: Date, timeZone = BUILDING_TIME_ZONE): number {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return get('hour') * 60 + get('minute');
}

/**
 * ¿La unidad está en "no molestar" en este momento?
 * - Activado sin horario: todo el día.
 * - Con horario: de `dndStart` (incluido) a `dndEnd` (excluido). Si el inicio es mayor que el fin,
 *   el rango cruza la medianoche (ej. 22:00 → 08:00).
 */
export function isDndActive(unit: DndSettings, now = new Date()): boolean {
  if (!unit.dndEnabled) return false;
  if (!unit.dndStart || !unit.dndEnd) return true;

  const start = toMinutes(unit.dndStart);
  const end = toMinutes(unit.dndEnd);
  if (start === end) return true;

  const current = localMinutes(now);
  return start < end ? current >= start && current < end : current >= start || current < end;
}
