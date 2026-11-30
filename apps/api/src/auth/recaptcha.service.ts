import { BadRequestException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

const VERIFY_URL = 'https://www.google.com/recaptcha/api/siteverify';

/**
 * Verifica el token de Google reCAPTCHA v2 ("No soy un robot").
 * Si RECAPTCHA_SECRET está vacío la verificación queda apagada (solo para pruebas locales).
 * En desarrollo se usan las claves de prueba de Google, que aceptan cualquier token.
 */
@Injectable()
export class RecaptchaService {
  private readonly logger = new Logger(RecaptchaService.name);
  private readonly secret: string;
  private readonly siteKey: string;

  constructor(config: ConfigService) {
    this.secret = config.get<string>('RECAPTCHA_SECRET', '').trim();
    this.siteKey = config.get<string>('RECAPTCHA_SITE_KEY', '').trim();
    if (!this.secret) {
      this.logger.warn('RECAPTCHA_SECRET vacío: el captcha no se verifica. No usar así en producción.');
    }
  }

  get enabled() {
    return Boolean(this.secret);
  }

  /** Lo que necesita la web para dibujar el captcha. La clave del sitio es pública. */
  publicConfig() {
    return { enabled: this.enabled && Boolean(this.siteKey), siteKey: this.enabled ? this.siteKey : null };
  }

  async verify(token: unknown): Promise<void> {
    if (!this.enabled) return;

    if (typeof token !== 'string' || !token.trim()) {
      throw new BadRequestException('Marcá la casilla "No soy un robot"');
    }

    const params = new URLSearchParams({ secret: this.secret, response: token });

    let result: { success?: boolean; 'error-codes'?: string[] };
    try {
      const res = await fetch(VERIFY_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params,
        signal: AbortSignal.timeout(8000),
      });
      result = (await res.json()) as typeof result;
    } catch (err) {
      this.logger.error(`No se pudo consultar reCAPTCHA: ${(err as Error).message}`);
      throw new ServiceUnavailableException('No pudimos verificar el captcha. Probá de nuevo en un momento.');
    }

    if (!result.success) {
      this.logger.warn(`Captcha rechazado: ${(result['error-codes'] ?? []).join(', ') || 'sin detalle'}`);
      throw new BadRequestException('El captcha venció o no es válido. Marcalo de nuevo.');
    }
  }
}
