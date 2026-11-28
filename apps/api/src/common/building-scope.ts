import { ForbiddenException } from '@nestjs/common';
import { AuthUser } from '../auth/decorators';

/** Devuelve el edificio del usuario o corta con 403 si no tiene uno asignado. */
export function requireBuilding(user: AuthUser): string {
  if (!user.buildingId) throw new ForbiddenException('Tu cuenta no está asociada a un edificio');
  return user.buildingId;
}
