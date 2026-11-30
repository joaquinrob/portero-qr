import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import { Role } from '@prisma/client';

/** Usuario autenticado que queda en `req.user`. */
export interface AuthUser {
  id: string;
  role: Role;
  buildingId: string | null;
}

/** Visitante validado por QR + ubicación (`req.visitor`). Lo emite el Módulo 02. */
export interface AuthVisitor {
  deviceId: string;
  buildingId: string;
}

export const IS_PUBLIC = 'isPublic';
export const ROLES = 'roles';
export const ALLOW_VISITOR = 'allowVisitor';

/** La ruta no requiere login. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Solo estos perfiles pueden usar la ruta. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES, roles);

/** La ruta acepta el `visitorToken` además (o en lugar) del JWT de usuario. */
export const AllowVisitor = () => SetMetadata(ALLOW_VISITOR, true);

export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): AuthUser => ctx.switchToHttp().getRequest().user,
);

export const CurrentVisitor = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): AuthVisitor => ctx.switchToHttp().getRequest().visitor,
);
