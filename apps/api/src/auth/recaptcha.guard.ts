import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { RecaptchaService } from './recaptcha.service';

/**
 * Exige un captcha válido en `body.captchaToken`.
 * Se usa con @UseGuards(RecaptchaGuard) en login, recuperar contraseña y aceptar invitación.
 * El DTO del endpoint tiene que declarar `captchaToken` (ver CaptchaDto) para pasar la validación global.
 */
@Injectable()
export class RecaptchaGuard implements CanActivate {
  constructor(private readonly recaptcha: RecaptchaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request>();
    // No mandamos remoteip: detrás de Caddy req.ip es la IP del proxy, no la del usuario.
    await this.recaptcha.verify(req.body?.captchaToken);
    return true;
  }
}
