import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DisplayMode, MemberRole, Role, Unit } from '@prisma/client';
import { requireMembership } from '../common/resident-scope';
import { displayTextOf } from '../common/unit-display';
import { unitLabel } from '../common/unit-label';
import { InvitationsService } from '../invitations/invitations.service';
import { PrismaService } from '../prisma/prisma.service';
import { isDndActive } from '../security/dnd';
import { UnitsService } from '../units/units.service';
import { InviteHousemateDto, UpdateMyUnitDto } from './dto';

const blankToNull = (v: string | null | undefined) => (v === undefined ? undefined : v?.trim() || null);

/** Cómo aparece en el listado, "no molestar" y convivientes. */
@Injectable()
export class MyUnitService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly invitations: InvitationsService,
    private readonly units: UnitsService,
  ) {}

  async get(userId: string, unitId?: string) {
    const { unit, role } = await requireMembership(this.prisma, userId, unitId);
    const building = await this.prisma.building.findUniqueOrThrow({
      where: { id: unit.buildingId },
      select: { name: true, address: true },
    });
    return { ...this.view(unit), myRole: role, building };
  }

  async update(userId: string, unitId: string | undefined, dto: UpdateMyUnitDto) {
    const { unit } = await requireMembership(this.prisma, userId, unitId);

    const displayMode = dto.displayMode ?? unit.displayMode;
    // undefined = no lo mandó (queda lo guardado); null = lo borró
    let displayName = blankToNull(dto.displayName);
    const alias = blankToNull(dto.alias);
    const finalName = displayName === undefined ? unit.displayName : displayName;
    const finalAlias = alias === undefined ? unit.alias : alias;
    if (displayMode === DisplayMode.NAME && !finalName) {
      // Si elige "nombre" sin escribir uno, se usa el de su cuenta
      const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { name: true } });
      displayName = user.name;
    }
    if (displayMode === DisplayMode.ALIAS && !finalAlias) {
      throw new BadRequestException('Escribí el alias que querés mostrar');
    }

    const dndStart = blankToNull(dto.dndStart);
    const dndEnd = blankToNull(dto.dndEnd);
    const finalStart = dndStart === undefined ? unit.dndStart : dndStart;
    const finalEnd = dndEnd === undefined ? unit.dndEnd : dndEnd;
    if (!finalStart !== !finalEnd) {
      throw new BadRequestException('Indicá la hora de inicio y la de fin, o dejá las dos vacías para todo el día');
    }

    const updated = await this.prisma.unit.update({
      where: { id: unit.id },
      data: { displayMode, displayName, alias, dndEnabled: dto.dndEnabled, dndStart, dndEnd },
    });
    return this.view(updated);
  }

  async members(userId: string, unitId?: string) {
    const { unit, role } = await requireMembership(this.prisma, userId, unitId);
    const [members, invitations] = await Promise.all([
      this.prisma.unitMember.findMany({
        where: { unitId: unit.id },
        orderBy: [{ role: 'asc' }, { createdAt: 'asc' }],
        select: {
          role: true,
          createdAt: true,
          user: { select: { id: true, name: true, email: true, active: true, lastLoginAt: true } },
        },
      }),
      this.prisma.invitation.findMany({
        where: { unitId: unit.id, acceptedAt: null, revokedAt: null },
        orderBy: { createdAt: 'desc' },
        select: { id: true, email: true, name: true, memberRole: true, expiresAt: true, createdAt: true },
      }),
    ]);
    return {
      unitId: unit.id,
      canManage: role === MemberRole.TITULAR,
      members: members.map((m) => ({ ...m, isMe: m.user.id === userId })),
      invitations,
    };
  }

  async invite(userId: string, unitId: string | undefined, dto: InviteHousemateDto) {
    const { unit } = await this.requireTitular(userId, unitId);
    return this.invitations.create({
      buildingId: unit.buildingId,
      unitId: unit.id,
      email: dto.email,
      name: dto.name,
      role: Role.RESIDENT,
      memberRole: MemberRole.CONVIVIENTE,
      invitedById: userId,
    });
  }

  async removeMember(userId: string, unitId: string | undefined, targetUserId: string) {
    const { unit } = await this.requireTitular(userId, unitId);
    if (targetUserId === userId) throw new BadRequestException('No podés quitarte a vos mismo de la unidad');
    const target = await this.prisma.unitMember.findUnique({
      where: { unitId_userId: { unitId: unit.id, userId: targetUserId } },
      select: { role: true },
    });
    if (!target) throw new NotFoundException('Esa persona no vive en la unidad');
    if (target.role !== MemberRole.CONVIVIENTE) {
      throw new ForbiddenException('Solo podés quitar convivientes. Para otros titulares, hablá con la administración.');
    }
    return this.units.removeMember(unit.buildingId, unit.id, targetUserId);
  }

  async revokeInvitation(userId: string, unitId: string | undefined, invitationId: string) {
    const { unit } = await this.requireTitular(userId, unitId);
    const inv = await this.prisma.invitation.findFirst({ where: { id: invitationId, unitId: unit.id } });
    if (!inv) throw new NotFoundException('La invitación no existe');
    return this.invitations.revoke(inv.id, unit.buildingId);
  }

  private async requireTitular(userId: string, unitId?: string) {
    const membership = await requireMembership(this.prisma, userId, unitId);
    if (membership.role !== MemberRole.TITULAR) {
      throw new ForbiddenException('Solo el titular de la unidad puede administrar convivientes');
    }
    return membership;
  }

  private view(unit: Unit) {
    return {
      id: unit.id,
      floor: unit.floor,
      number: unit.number,
      label: unitLabel(unit),
      displayMode: unit.displayMode,
      displayName: unit.displayName,
      alias: unit.alias,
      displayText: displayTextOf(unit),
      dndEnabled: unit.dndEnabled,
      dndStart: unit.dndStart,
      dndEnd: unit.dndEnd,
      dndActive: isDndActive(unit),
    };
  }
}
