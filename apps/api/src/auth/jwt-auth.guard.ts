import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../prisma/prisma.service';
import { ALLOW_VISITOR, IS_PUBLIC } from './decorators';

interface TokenPayload {
  sub: string;
  kind?: 'visitor';
  role?: string;
  buildingId?: string | null;
}

/**
 * Guard global: toda ruta requiere login salvo que tenga @Public().
 * - JWT de usuario → `req.user` (se relee de la base para respetar bajas y cambios de perfil).
 * - visitorToken   → `req.visitor`, solo en rutas con @AllowVisitor().
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const req = ctx.switchToHttp().getRequest();
    const header: string | undefined = req.headers.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) throw new UnauthorizedException('Tenés que iniciar sesión');

    let payload: TokenPayload;
    try {
      payload = await this.jwt.verifyAsync<TokenPayload>(token);
    } catch {
      throw new UnauthorizedException('La sesión venció, volvé a ingresar');
    }

    if (payload.kind === 'visitor') {
      if (!this.reflector.getAllAndOverride<boolean>(ALLOW_VISITOR, targets) || !payload.buildingId) {
        throw new UnauthorizedException('Acceso no permitido');
      }
      req.visitor = { deviceId: payload.sub, buildingId: payload.buildingId };
      return true;
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, role: true, buildingId: true, active: true, building: { select: { active: true } } },
    });
    if (!user || !user.active) throw new UnauthorizedException('La cuenta no está activa');
    if (user.building && !user.building.active) {
      throw new UnauthorizedException('El edificio está dado de baja en la plataforma');
    }

    req.user = { id: user.id, role: user.role, buildingId: user.buildingId };
    return true;
  }
}
