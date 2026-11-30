import { Prisma } from '@prisma/client';
import { randomInt } from 'crypto';

export const PASS_STATUSES = ['ACTIVE', 'UPCOMING', 'EXPIRED', 'USED', 'REVOKED'] as const;
export type PassStatus = (typeof PASS_STATUSES)[number];

export const PASS_STATUS_LABEL: Record<PassStatus, string> = {
  ACTIVE: 'Vigente',
  UPCOMING: 'Próximo',
  EXPIRED: 'Vencido',
  USED: 'Usado',
  REVOKED: 'Anulado',
};

interface PassDates {
  validFrom: Date;
  validTo: Date;
  usedAt: Date | null;
  revokedAt: Date | null;
}

/** Estado de un pase en un momento dado. Anulado y usado tienen prioridad sobre las fechas. */
export function passStatus(pass: PassDates, now = new Date()): PassStatus {
  if (pass.revokedAt) return 'REVOKED';
  if (pass.usedAt) return 'USED';
  if (pass.validTo <= now) return 'EXPIRED';
  if (pass.validFrom > now) return 'UPCOMING';
  return 'ACTIVE';
}

/** El mismo criterio que `passStatus`, como filtro de Prisma. */
export function passStatusWhere(status: PassStatus, now = new Date()): Prisma.GuestPassWhereInput {
  const open = { revokedAt: null, usedAt: null };
  switch (status) {
    case 'REVOKED':
      return { revokedAt: { not: null } };
    case 'USED':
      return { revokedAt: null, usedAt: { not: null } };
    case 'EXPIRED':
      return { ...open, validTo: { lte: now } };
    case 'UPCOMING':
      return { ...open, validFrom: { gt: now } };
    case 'ACTIVE':
      return { ...open, validFrom: { lte: now }, validTo: { gt: now } };
  }
}

/** Sin 0/O ni 1/I/L para que se pueda dictar o copiar sin confundirse. */
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 6;

export function generatePassCode(): string {
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return code;
}

/** Lo que escribe el invitado: sin espacios ni guiones y en mayúsculas. */
export function normalizePassCode(input: string): string {
  return input.replace(/[\s-]/g, '').toUpperCase();
}
