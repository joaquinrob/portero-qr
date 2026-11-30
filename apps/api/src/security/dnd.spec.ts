import { isDndActive, localMinutes, toMinutes } from './dnd';

/** Fecha en UTC para una hora de Argentina (UTC−3, sin horario de verano). */
const at = (hhmm: string) => new Date(`2026-11-29T${hhmm}:00-03:00`);

describe('toMinutes / localMinutes', () => {
  it('convierte HH:mm', () => {
    expect(toMinutes('00:00')).toBe(0);
    expect(toMinutes('22:30')).toBe(1350);
  });

  it('usa la hora del edificio aunque el servidor esté en UTC', () => {
    expect(localMinutes(new Date('2026-11-29T01:15:00Z'))).toBe(toMinutes('22:15'));
  });
});

describe('isDndActive', () => {
  const base = { dndEnabled: true, dndStart: null, dndEnd: null };

  it('desactivado nunca bloquea', () => {
    expect(isDndActive({ ...base, dndEnabled: false, dndStart: '00:00', dndEnd: '23:59' }, at('12:00'))).toBe(false);
  });

  it('activado sin horario es todo el día', () => {
    expect(isDndActive(base, at('03:00'))).toBe(true);
    expect(isDndActive(base, at('15:00'))).toBe(true);
  });

  it('rango en el mismo día: incluye el inicio y excluye el fin', () => {
    const siesta = { ...base, dndStart: '14:00', dndEnd: '17:00' };
    expect(isDndActive(siesta, at('13:59'))).toBe(false);
    expect(isDndActive(siesta, at('14:00'))).toBe(true);
    expect(isDndActive(siesta, at('16:59'))).toBe(true);
    expect(isDndActive(siesta, at('17:00'))).toBe(false);
  });

  it('rango que cruza la medianoche', () => {
    const noche = { ...base, dndStart: '22:00', dndEnd: '08:00' };
    expect(isDndActive(noche, at('21:59'))).toBe(false);
    expect(isDndActive(noche, at('23:30'))).toBe(true);
    expect(isDndActive(noche, at('02:00'))).toBe(true);
    expect(isDndActive(noche, at('08:00'))).toBe(false);
  });

  it('inicio igual al fin cuenta como todo el día', () => {
    expect(isDndActive({ ...base, dndStart: '09:00', dndEnd: '09:00' }, at('20:00'))).toBe(true);
  });
});
