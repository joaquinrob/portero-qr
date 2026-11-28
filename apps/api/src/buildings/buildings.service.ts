import { Injectable } from '@nestjs/common';
import { Building, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export const defaultMqttTopic = (buildingId: string) => `portero/edificio/${buildingId}/cerradura`;

@Injectable()
export class BuildingsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Edificio con contadores para el panel de la administración. */
  async getOverview(buildingId: string) {
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const [building, units, residents, pendingInvitations, visits30d, missed30d] = await Promise.all([
      this.prisma.building.findUniqueOrThrow({ where: { id: buildingId } }),
      this.prisma.unit.count({ where: { buildingId } }),
      this.prisma.unitMember.count({ where: { unit: { buildingId } } }),
      this.prisma.invitation.count({ where: { buildingId, acceptedAt: null, revokedAt: null } }),
      this.prisma.visit.count({ where: { buildingId, startedAt: { gte: since } } }),
      this.prisma.visit.count({ where: { buildingId, startedAt: { gte: since }, status: 'MISSED' } }),
    ]);
    return {
      ...this.withDefaults(building),
      stats: { units, residents, pendingInvitations, visits30d, missed30d },
      setup: {
        hasLocation: building.latitude !== null && building.longitude !== null,
        hasUnits: units > 0,
        hasResidents: residents > 0,
      },
    };
  }

  async update(buildingId: string, data: Prisma.BuildingUpdateInput) {
    const building = await this.prisma.building.update({ where: { id: buildingId }, data });
    return this.withDefaults(building);
  }

  /** Completa el tópico MQTT por defecto para que la web lo muestre. */
  withDefaults(b: Building) {
    return { ...b, mqttTopicEffective: b.mqttTopic || defaultMqttTopic(b.id) };
  }
}
