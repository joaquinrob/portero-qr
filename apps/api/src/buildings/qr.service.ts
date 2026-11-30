import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Building } from '@prisma/client';
import { createHmac, timingSafeEqual } from 'crypto';
import QRCode from 'qrcode';
import { PrismaService } from '../prisma/prisma.service';

const SIG_LENGTH = 22; // 22 caracteres base64url ≈ 132 bits de la firma

/**
 * Token del cartel QR (CONTRATO.md §5):
 *   token = `${buildingId}.${qrVersion}.${firma}`
 *   firma = base64url(HMAC_SHA256(QR_SECRET, `${buildingId}.${qrVersion}`)).slice(0, 22)
 *
 * No se guarda el token en la base: se puede recalcular. Regenerar el cartel solo incrementa
 * `qrVersion`, y como la firma depende de la versión, todos los carteles anteriores dejan de valer.
 */
@Injectable()
export class QrService {
  private readonly secret: string;
  private readonly webUrl: string;

  constructor(
    config: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    const secret = config.get<string>('QR_SECRET');
    if (!secret || secret.length < 32) throw new Error('QR_SECRET no está configurado (mínimo 32 caracteres)');
    this.secret = secret;
    this.webUrl = config.get<string>('PUBLIC_WEB_URL', 'http://localhost:3000').replace(/\/$/, '');
  }

  private sign(buildingId: string, version: number) {
    return createHmac('sha256', this.secret)
      .update(`${buildingId}.${version}`)
      .digest('base64url')
      .slice(0, SIG_LENGTH);
  }

  tokenFor(b: Pick<Building, 'id' | 'qrVersion'>) {
    return `${b.id}.${b.qrVersion}.${this.sign(b.id, b.qrVersion)}`;
  }

  urlFor(b: Pick<Building, 'id' | 'qrVersion'>) {
    return `${this.webUrl}/q/${this.tokenFor(b)}`;
  }

  /**
   * Valida un token escaneado y devuelve el edificio. Lo usa el Módulo 02 (portero).
   * Falla si la firma no coincide, si la versión ya fue reemplazada o si el edificio está inactivo.
   */
  async verify(token: string): Promise<Building> {
    const invalid = new UnauthorizedException('El código QR no es válido o fue reemplazado');
    const parts = token.split('.');
    if (parts.length !== 3) throw invalid;

    const [buildingId, versionStr, signature] = parts;
    const version = Number(versionStr);
    if (!buildingId || !Number.isInteger(version) || version < 1) throw invalid;

    const expected = Buffer.from(this.sign(buildingId, version));
    const given = Buffer.from(signature);
    // Comparación en tiempo constante para no filtrar la firma por diferencias de tiempo
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) throw invalid;

    const building = await this.prisma.building.findUnique({ where: { id: buildingId } });
    if (!building || !building.active || building.qrVersion !== version) throw invalid;
    return building;
  }

  /** Datos del cartel para la administración: URL, token y el QR en SVG listo para imprimir. */
  async poster(b: Building) {
    const url = this.urlFor(b);
    const svg = await QRCode.toString(url, {
      type: 'svg',
      errorCorrectionLevel: 'M',
      margin: 1,
      color: { dark: '#18191d', light: '#ffffff' },
    });
    return {
      url,
      token: this.tokenFor(b),
      qrVersion: b.qrVersion,
      regeneratedAt: b.qrRegeneratedAt,
      svg,
    };
  }

  async regenerate(buildingId: string) {
    const building = await this.prisma.building.update({
      where: { id: buildingId },
      data: { qrVersion: { increment: 1 }, qrRegeneratedAt: new Date() },
    });
    return this.poster(building);
  }
}
