import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { User } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { BCRYPT_ROUNDS } from './tokens';

const DUMMY_HASH = bcrypt.hashSync('usuario-inexistente', BCRYPT_ROUNDS);

/** Datos del usuario que se pueden mandar al cliente (sin hash de contraseña). */
export function publicUser(u: User) {
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    role: u.role,
    buildingId: u.buildingId,
    active: u.active,
    lastLoginAt: u.lastLoginAt,
    createdAt: u.createdAt,
  };
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  /** Emite el JWT de sesión con el payload definido en CONTRATO.md §3. */
  async issueSession(user: User) {
    const accessToken = await this.jwt.signAsync({
      sub: user.id,
      role: user.role,
      buildingId: user.buildingId,
    });
    return { accessToken, user: publicUser(user) };
  }

  async login(email: string, password: string) {
    const user = await this.prisma.user.findUnique({
      where: { email },
      include: { building: { select: { active: true } } },
    });
    // Se compara siempre (aunque no exista) para no revelar por tiempo qué correos están registrados.
    const hash = user?.passwordHash ?? DUMMY_HASH;
    const ok = await bcrypt.compare(password, hash);

    if (!user || !user.passwordHash || !ok) {
      throw new UnauthorizedException('Correo o contraseña incorrectos');
    }
    if (!user.active) throw new UnauthorizedException('La cuenta está desactivada');
    if (user.building && !user.building.active) {
      throw new UnauthorizedException('El edificio está dado de baja en la plataforma');
    }

    const updated = await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });
    return this.issueSession(updated);
  }

  async me(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: {
        building: { select: { id: true, name: true, address: true, lockType: true } },
        memberships: {
          select: { role: true, unit: { select: { id: true, floor: true, number: true } } },
        },
      },
    });
    return {
      ...publicUser(user),
      building: user.building,
      units: user.memberships.map((m) => ({ ...m.unit, memberRole: m.role })),
    };
  }

  async changePassword(userId: string, current: string, next: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!user.passwordHash || !(await bcrypt.compare(current, user.passwordHash))) {
      throw new BadRequestException('La contraseña actual no es correcta');
    }
    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash: await bcrypt.hash(next, BCRYPT_ROUNDS) },
    });
    return { ok: true };
  }
}
