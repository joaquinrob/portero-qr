import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Unidad sobre la que actúa el residente. Casi siempre tiene una sola; si tiene varias,
 * la web manda `unitId` y acá se verifica que sea suya. Sin `unitId` se usa la primera.
 */
export async function requireMembership(prisma: PrismaService, userId: string, unitId?: string) {
  const membership = await prisma.unitMember.findFirst({
    where: { userId, ...(unitId ? { unitId } : {}) },
    orderBy: { createdAt: 'asc' },
    include: { unit: true },
  });
  if (!membership) {
    throw unitId ? new NotFoundException('No sos residente de esa unidad') : new ForbiddenException('Tu cuenta no tiene una unidad asignada');
  }
  return membership;
}

/** Todas las unidades del residente (para historial y pases). */
export async function residentUnitIds(prisma: PrismaService, userId: string): Promise<string[]> {
  const memberships = await prisma.unitMember.findMany({ where: { userId }, select: { unitId: true } });
  return memberships.map((m) => m.unitId);
}
