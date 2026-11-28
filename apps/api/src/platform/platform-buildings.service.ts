import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import { InvitationsService } from '../invitations/invitations.service';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class PlatformBuildingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly invitations: InvitationsService,
  ) {}

  async list(q?: string) {
    const term = q?.trim();
    const where: Prisma.BuildingWhereInput = term
      ? {
          OR: [
            { name: { contains: term, mode: 'insensitive' } },
            { address: { contains: term, mode: 'insensitive' } },
          ],
        }
      : {};
    const buildings = await this.prisma.building.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        _count: { select: { units: true, visits: true } },
        users: { where: { role: Role.BUILDING_ADMIN }, select: { id: true, name: true, email: true } },
      },
    });
    const residents = await this.prisma.user.groupBy({
      by: ['buildingId'],
      where: { role: Role.RESIDENT, active: true, buildingId: { in: buildings.map((b) => b.id) } },
      _count: true,
    });
    const residentsBy = new Map(residents.map((r) => [r.buildingId, r._count]));

    return buildings.map(({ _count, users, ...b }) => ({
      id: b.id,
      name: b.name,
      address: b.address,
      active: b.active,
      createdAt: b.createdAt,
      hasLocation: b.latitude !== null,
      lockType: b.lockType,
      admins: users,
      counts: { units: _count.units, visits: _count.visits, residents: residentsBy.get(b.id) ?? 0 },
    }));
  }

  /** Da de alta el edificio e invita por correo a su administración. */
  async create(name: string, address: string, adminEmail: string, adminName: string, invitedById: string) {
    const building = await this.prisma.building.create({ data: { name: name.trim(), address: address.trim() } });
    try {
      const invitation = await this.invitations.create({
        buildingId: building.id,
        email: adminEmail,
        name: adminName,
        role: Role.BUILDING_ADMIN,
        invitedById,
      });
      return { building, invitation };
    } catch (e) {
      // Si la invitación falla (ej. el correo ya es de otro edificio), no dejar un edificio huérfano
      await this.prisma.building.delete({ where: { id: building.id } });
      throw e;
    }
  }

  async detail(id: string) {
    const building = await this.prisma.building.findUnique({
      where: { id },
      include: {
        users: {
          where: { role: Role.BUILDING_ADMIN },
          select: { id: true, name: true, email: true, active: true, lastLoginAt: true },
        },
        invitations: {
          where: { role: Role.BUILDING_ADMIN, acceptedAt: null, revokedAt: null },
          select: { id: true, email: true, name: true, expiresAt: true, createdAt: true },
        },
        _count: { select: { units: true, visits: true, announcements: true } },
      },
    });
    if (!building) throw new NotFoundException('El edificio no existe');
    const { users, invitations, _count, ...rest } = building;
    return { ...rest, admins: users, pendingAdminInvitations: invitations, counts: _count };
  }

  async update(id: string, data: { name?: string; address?: string; active?: boolean }) {
    await this.detail(id);
    return this.prisma.building.update({ where: { id }, data });
  }

  async inviteAdmin(buildingId: string, email: string, name: string, invitedById: string) {
    await this.detail(buildingId);
    return this.invitations.create({ buildingId, email, name, role: Role.BUILDING_ADMIN, invitedById });
  }
}
