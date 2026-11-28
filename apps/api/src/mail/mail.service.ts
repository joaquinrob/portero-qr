import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import nodemailer, { Transporter } from 'nodemailer';

export interface MailInput {
  to: string;
  subject: string;
  html: string;
}

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transporter: Transporter;
  private readonly from: string;

  constructor(config: ConfigService) {
    const user = config.get<string>('SMTP_USER');
    this.transporter = nodemailer.createTransport({
      host: config.get<string>('SMTP_HOST', 'localhost'),
      port: Number(config.get('SMTP_PORT', 1025)),
      secure: config.get('SMTP_SECURE') === 'true',
      auth: user ? { user, pass: config.get<string>('SMTP_PASS') } : undefined,
    });
    this.from = config.get<string>('MAIL_FROM', 'Portero QR <no-responder@portero.local>');
  }

  /** Envía un correo. Si falla, lo registra y devuelve false (nunca rompe el flujo principal). */
  async send({ to, subject, html }: MailInput): Promise<boolean> {
    try {
      await this.transporter.sendMail({ from: this.from, to, subject, html });
      return true;
    } catch (err) {
      this.logger.error(`No se pudo enviar el correo a ${to}: ${(err as Error).message}`);
      return false;
    }
  }

  /** Envía el mismo correo a varios destinatarios, de a uno (no expone direcciones entre sí). */
  async sendMany(recipients: string[], subject: string, html: string): Promise<number> {
    let sent = 0;
    for (const to of recipients) {
      if (await this.send({ to, subject, html })) sent++;
    }
    return sent;
  }
}
