import { Injectable, NotFoundException } from '@nestjs/common';
import { MailService } from '../mail/mail.service';
import { announcementEmail } from '../mail/templates';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class AnnouncementsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
  ) {}

  list(buildingId: string, take = 50) {
    return this.prisma.announcement.findMany({
      where: { buildingId },
      orderBy: { createdAt: 'desc' },
      take,
      include: { author: { select: { name: true } } },
    });
  }

  /** Publica un comunicado y, si se pide, lo manda por correo a todos los residentes activos. */
  async create(buildingId: string, authorId: string, title: string, body: string, sendEmail: boolean) {
    const announcement = await this.prisma.announcement.create({
      data: { buildingId, authorId, title: title.trim(), body: body.trim() },
      include: { author: { select: { name: true } } },
    });

    let emailed = 0;
    if (sendEmail) {
      const [building, residents] = await Promise.all([
        this.prisma.building.findUniqueOrThrow({ where: { id: buildingId } }),
        this.prisma.user.findMany({
          where: { buildingId, role: 'RESIDENT', active: true, passwordHash: { not: null } },
          select: { email: true },
        }),
      ]);
      const { subject, html } = announcementEmail({ buildingName: building.name, title, body });
      emailed = await this.mail.sendMany(residents.map((r) => r.email), subject, html);
    }
    return { ...announcement, emailed };
  }

  async remove(buildingId: string, id: string) {
    const { count } = await this.prisma.announcement.deleteMany({ where: { id, buildingId } });
    if (!count) throw new NotFoundException('El comunicado no existe');
    return { ok: true };
  }
}
