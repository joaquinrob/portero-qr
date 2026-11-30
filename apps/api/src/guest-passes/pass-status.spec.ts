import { CODE_LENGTH, generatePassCode, normalizePassCode, passStatus } from './pass-status';

const now = new Date('2026-11-29T12:00:00Z');
const hours = (h: number) => new Date(now.getTime() + h * 3_600_000);
const pass = (over: Partial<Parameters<typeof passStatus>[0]> = {}) => ({
  validFrom: hours(-1),
  validTo: hours(2),
  usedAt: null,
  revokedAt: null,
  ...over,
});

describe('passStatus', () => {
  it('vigente dentro del horario', () => {
    expect(passStatus(pass(), now)).toBe('ACTIVE');
  });

  it('próximo antes del inicio', () => {
    expect(passStatus(pass({ validFrom: hours(1) }), now)).toBe('UPCOMING');
  });

  it('vencido al llegar el fin (el fin no está incluido)', () => {
    expect(passStatus(pass({ validTo: now }), now)).toBe('EXPIRED');
  });

  it('usado y anulado tienen prioridad sobre las fechas', () => {
    expect(passStatus(pass({ usedAt: hours(-0.5), validTo: hours(-0.1) }), now)).toBe('USED');
    expect(passStatus(pass({ revokedAt: hours(-0.5), usedAt: hours(-0.2) }), now)).toBe('REVOKED');
  });
});

describe('códigos de pase', () => {
  it('tienen 6 caracteres sin letras ni números confundibles', () => {
    for (let i = 0; i < 500; i++) {
      const code = generatePassCode();
      expect(code).toHaveLength(CODE_LENGTH);
      expect(code).toMatch(/^[A-HJKMNP-Z2-9]+$/);
    }
  });

  it('se normaliza lo que escribe el invitado', () => {
    expect(normalizePassCode(' k7m-2qx ')).toBe('K7M2QX');
  });
});
