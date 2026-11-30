import { DisplayMode, Unit } from '@prisma/client';

/** Nombre que el residente eligió mostrar en el listado del portero. Nunca emails ni teléfonos. */
export function displayTextOf(unit: Pick<Unit, 'displayMode' | 'displayName' | 'alias'>): string | null {
  if (unit.displayMode === DisplayMode.NAME) return unit.displayName?.trim() || null;
  if (unit.displayMode === DisplayMode.ALIAS) return unit.alias?.trim() || null;
  return null;
}
