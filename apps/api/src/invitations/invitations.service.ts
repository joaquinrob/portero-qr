import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Invitation, MemberRole, Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { AuthService } from '../auth/auth.service';
import { BCRYPT_ROUNDS, hashToken, newOneTimeToken } from '../auth/tokens';
import { MailService } from '../mail/mail.service';
import { invitationEmail } from '../mail/templates';
import { PrismaService } from '../prisma/prisma.service';
import { unitLabel } from '../common/unit-label';

const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 días

export interface CreateInvitationInput {
  buildingId: string;
  email: string;
  name: string;
  role: Role; // BUILDING_ADMIN o RESIDENT
  unitId?: string | null;
  memberRole?: MemberRole | null;
  invitedById?: string | null;
}

/**
 * Invitaciones por correo. Lo usan el Módulo 07 (administración invita residentes),
 * el Módulo 09 (sistema invita administraciones) y el Módulo 04 (residente suma convivientes).
 */
@Injectable()
export class InvitationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly config: ConfigService,
    private readonly auth: AuthService,
  ) {}

  async create(input: CreateInvitationInput) {
    const email = input.email.trim().toLowerCase();
    if (input.role === Role.SYSTEM_ADMIN) throw new BadRequestException('Perfil no permitido');
    if (input.role === Role.RESIDENT && !input.unitId) {
      throw new BadRequestException('La invitación de residente necesita una unidad');
    }

    const existing = await this.prisma.user.findUnique({
      where: { email },
      include: { memberships: true },
    });
    if (existing) this.assertCompatible(existing, input);
    if (existing && input.unitId && existing.memberships.some((m) => m.unitId === input.unitId)) {
      throw new ConflictException('Esa persona ya es residente de la unidad');
    }

    // Una sola invitación pendiente por correo y destino
    await this.prisma.invitation.updateMany({
      where: {
        email,
        buildingId: input.buildingId,
        unitId: input.unitId ?? null,
        acceptedAt: null,
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });

    const { token, tokenHash } = newOneTimeToken();
    const invitation = await this.prisma.invitation.create({
      data: {
        email,
        name: input.name.trim(),
        role: input.role,
        memberRole: input.role === Role.RESIDENT ? (input.memberRole ?? MemberRole.TITULAR) : null,
        buildingId: input.buildingId,
        unitId: input.unitId ?? null,
        invitedById: input.invitedById ?? null,
        tokenHash,
        expiresAt: new Date(Date.now() + INVITATION_TTL_MS),
      },
    });
    await this.sendEmail(invitation, token);
    return this.toPublic(invitation);
  }

  /** Genera un token nuevo (el anterior deja de servir) y reenvía el correo. */
  async resend(id: string, buildingId?: string) {
    const inv = await this.findPending(id, buildingId);
    const { token, tokenHash } = newOneTimeToken();
    const updated = await this.prisma.invitation.update({
      where: { id: inv.id },
      data: { tokenHash, expiresAt: new Date(Date.now() + INVITATION_TTL_MS) },
    });
    await this.sendEmail(updated, token);
    return this.toPublic(updated);
  }

  async revoke(id: string, buildingId?: string) {
    const inv = await this.findPending(id, buildingId);
    await this.prisma.invitation.update({ where: { id: inv.id }, data: { revokedAt: new Date() } });
    return { ok: true };
  }

  listPending(buildingId: string) {
    return this.prisma.invitation.findMany({
      where: { buildingId, acceptedAt: null, revokedAt: null },
      orderBy: { createdAt: 'desc' },
      select: PUBLIC_SELECT,
    });
  }

  /** Datos para la pantalla "Aceptar invitación". */
  async preview(token: string) {
    const inv = await this.findValidByToken(token);
    const existing = await this.prisma.user.findUnique({
      where: { email: inv.email },
      select: { passwordHash: true },
    });
    return {
      email: inv.email,
      name: inv.name,
      role: inv.role,
      building: { id: inv.building.id, name: inv.building.name, address: inv.building.address },
      unit: inv.unit ? { id: inv.unit.id, label: unitLabel(inv.unit) } : null,
      // Si ya tiene cuenta, la web pide su contraseña actual en vez de crear una nueva
      existingAccount: Boolean(existing?.passwordHash),
      expiresAt: inv.expiresAt,
    };
  }

  async accept(token: string, password: string, name?: string) {
    const inv = await this.findValidByToken(token);
    const existing = await this.prisma.user.findUnique({
      where: { email: inv.email },
      include: { memberships: true },
    });

    const user = await this.prisma.$transaction(async (tx) => {
      let user;
      if (existing?.passwordHash) {
        // Cuenta existente: confirma identidad con su contraseña y suma el nuevo acceso
        if (!(await bcrypt.compare(password, existing.passwordHash))) {
          throw new BadRequestException('Ya tenés una cuenta: ingresá tu contraseña actual');
        }
        this.assertCompatible(existing, inv);
        user = await tx.user.update({
          where: { id: existing.id },
          data: { buildingId: inv.buildingId, active: true },
        });
      } else {
        const data = {
          name: name?.trim() || inv.name,
          role: inv.role,
          buildingId: inv.buildingId,
          passwordHash: await bcrypt.hash(password, BCRYPT_ROUNDS),
          active: true,
        };
        user = existing
          ? await tx.user.update({ where: { id: existing.id }, data })
          : await tx.user.create({ data: { ...data, email: inv.email } });
      }

      if (inv.unitId) {
        await tx.unitMember.upsert({
          where: { unitId_userId: { unitId: inv.unitId, userId: user.id } },
          update: {},
          create: { unitId: inv.unitId, userId: user.id, role: inv.memberRole ?? MemberRole.TITULAR },
        });
      }
      await tx.invitation.update({ where: { id: inv.id }, data: { acceptedAt: new Date() } });
      return tx.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    });

    return this.auth.issueSession(user);
  }

  // ───────────────────────────── helpers ─────────────────────────────

  /** Un mismo correo no puede ser residente/administración de dos edificios ni cambiar de perfil por invitación. */
  private assertCompatible(
    user: { role: Role; buildingId: string | null },
    target: { role: Role; buildingId: string },
  ) {
    if (user.role === Role.SYSTEM_ADMIN) {
      throw new ConflictException('Ese correo pertenece a un administrador del sistema');
    }
    if (user.buildingId && user.buildingId !== target.buildingId) {
      throw new ConflictException('Ese correo ya está registrado en otro edificio');
    }
    if (user.role !== target.role) {
      throw new ConflictException('Ese correo ya tiene una cuenta con otro perfil');
    }
  }

  private async findPending(id: string, buildingId?: string) {
    const inv = await this.prisma.invitation.findFirst({
      where: { id, ...(buildingId ? { buildingId } : {}), acceptedAt: null, revokedAt: null },
    });
    if (!inv) throw new NotFoundException('La invitación no existe o ya fue usada');
    return inv;
  }

  private async findValidByToken(token: string) {
    const inv = await this.prisma.invitation.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { building: true, unit: true },
    });
    if (!inv || inv.revokedAt) throw new NotFoundException('La invitación no es válida');
    if (inv.acceptedAt) throw new BadRequestException('Esta invitación ya fue aceptada. Ingresá con tu correo.');
    if (inv.expiresAt < new Date()) {
      throw new BadRequestException('La invitación venció. Pedile a la administración que te la reenvíe.');
    }
    if (!inv.building.active) throw new BadRequestException('El edificio no está activo');
    return inv;
  }

  private async sendEmail(inv: Invitation, token: string) {
    const [building, unit] = await Promise.all([
      this.prisma.building.findUniqueOrThrow({ where: { id: inv.buildingId } }),
      inv.unitId ? this.prisma.unit.findUnique({ where: { id: inv.unitId } }) : null,
    ]);
    const link = `${this.config.get('PUBLIC_WEB_URL')}/invitacion/${token}`;
    await this.mail.send({
      to: inv.email,
      ...invitationEmail({
        name: inv.name,
        role: inv.role,
        buildingName: building.name,
        unitLabel: unit ? unitLabel(unit) : null,
        link,
      }),
    });
  }

  private toPublic(inv: Invitation) {
    const { tokenHash: _omit, ...rest } = inv;
    return rest;
  }
}

const PUBLIC_SELECT = {
  id: true,
  email: true,
  name: true,
  role: true,
  memberRole: true,
  unitId: true,
  expiresAt: true,
  createdAt: true,
} as const;
