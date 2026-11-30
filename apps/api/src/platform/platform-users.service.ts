import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import { publicUser } from '../auth/auth.service';
import { unitLabel } from '../common/unit-label';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class PlatformUsersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(opts: { q?: string; role?: Role; buildingId?: string; page?: number; pageSize?: number }) {
    const page = opts.page ?? 1;
    const pageSize = opts.pageSize ?? 20;
    const term = opts.q?.trim();
    const where: Prisma.UserWhereInput = {
      ...(opts.role ? { role: opts.role } : {}),
      ...(opts.buildingId ? { buildingId: opts.buildingId } : {}),
      ...(term
        ? {
            OR: [
              { name: { contains: term, mode: 'insensitive' } },
              { email: { contains: term, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [total, users] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        orderBy: [{ role: 'asc' }, { name: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          building: { select: { id: true, name: true } },
          memberships: { select: { role: true, unit: { select: { floor: true, number: true } } } },
        },
      }),
    ]);

    return {
      items: users.map((u) => ({
        ...publicUser(u),
        building: u.building,
        units: u.memberships.map((m) => unitLabel(m.unit)),
        pendingActivation: !u.passwordHash,
      })),
      total,
      page,
      pageSize,
    };
  }

  /**
   * Cambia nombre, estado o perfil.
   * Reglas: no se puede modificar el propio perfil/estado (para no quedarse sin administrador),
   * y los residentes no cambian de perfil porque dependen de su unidad.
   */
  async update(actorId: string, id: string, data: { name?: string; role?: Role; active?: boolean }) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException('El usuario no existe');

    const changesAccess = data.role !== undefined || data.active !== undefined;
    if (id === actorId && changesAccess) {
      throw new BadRequestException('No podés cambiar tu propio perfil ni desactivar tu cuenta');
    }

    const patch: Prisma.UserUpdateInput = {};
    if (data.name !== undefined) patch.name = data.name.trim();
    if (data.active !== undefined) patch.active = data.active;

    if (data.role !== undefined && data.role !== user.role) {
      if (user.role === Role.RESIDENT || data.role === Role.RESIDENT) {
        throw new BadRequestException('Los residentes se gestionan desde las unidades del edificio');
      }
      if (data.role === Role.BUILDING_ADMIN && !user.buildingId) {
        throw new BadRequestException(
          'Para que sea administración de un edificio, invitalo desde la ficha del edificio',
        );
      }
      patch.role = data.role;
      // El administrador del sistema no pertenece a ningún edificio
      if (data.role === Role.SYSTEM_ADMIN) patch.building = { disconnect: true };
    }

    const updated = await this.prisma.user.update({ where: { id }, data: patch });
    if (updated.active === false) {
      await this.prisma.pushSubscription.deleteMany({ where: { userId: id } });
    }
    return publicUser(updated);
  }
}
