// Datos de prueba para desarrollo. Correr con: pnpm --filter api db:seed
// Es idempotente: se puede correr varias veces sin duplicar nada.
//
// Usuarios (todos con la contraseña de prueba de abajo):
//   admin@portero.local        Administrador del sistema
//   administracion@portero.local  Administración del Edificio Alsina
//   residente1@portero.local   Titular del 1° A
//   residente2@portero.local   Titular del 2° B

import { CallType, DisplayMode, MemberRole, PrismaClient, Role, VisitStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();
const TEST_PASSWORD = 'Portero2026!';

async function upsertUser(email: string, name: string, role: Role, buildingId: string | null, hash: string) {
  return prisma.user.upsert({
    where: { email },
    update: { name, role, buildingId, passwordHash: hash, active: true },
    create: { email, name, role, buildingId, passwordHash: hash },
  });
}

async function main() {
  const hash = await bcrypt.hash(TEST_PASSWORD, 10);

  await upsertUser('admin@portero.local', 'Admin del sistema', Role.SYSTEM_ADMIN, null, hash);

  const building =
    (await prisma.building.findFirst({ where: { name: 'Edificio Alsina' } })) ??
    (await prisma.building.create({
      data: {
        name: 'Edificio Alsina',
        address: 'Alsina 65, Bahía Blanca',
        latitude: -38.718318,
        longitude: -62.266348,
        radiusMeters: 50,
        lockType: 'MQTT_RELAY',
      },
    }));

  await upsertUser('administracion@portero.local', 'Administración Alsina', Role.BUILDING_ADMIN, building.id, hash);

  const floors = ['PB', '1', '2', '3'];
  const numbers = ['A', 'B'];
  for (const floor of floors) {
    for (const number of numbers) {
      await prisma.unit.upsert({
        where: { buildingId_floor_number: { buildingId: building.id, floor, number } },
        update: {},
        create: { buildingId: building.id, floor, number },
      });
    }
  }

  const residents = [
    { email: 'residente1@portero.local', name: 'Lucía Fernández', floor: '1', number: 'A', mode: DisplayMode.NAME },
    { email: 'residente2@portero.local', name: 'Martín Gómez', floor: '2', number: 'B', mode: DisplayMode.ALIAS },
  ];
  for (const r of residents) {
    const user = await upsertUser(r.email, r.name, Role.RESIDENT, building.id, hash);
    const unit = await prisma.unit.update({
      where: { buildingId_floor_number: { buildingId: building.id, floor: r.floor, number: r.number } },
      data: {
        displayMode: r.mode,
        displayName: r.mode === DisplayMode.NAME ? r.name : null,
        alias: r.mode === DisplayMode.ALIAS ? 'Familia G.' : null,
      },
    });
    await prisma.unitMember.upsert({
      where: { unitId_userId: { unitId: unit.id, userId: user.id } },
      update: {},
      create: { unitId: unit.id, userId: user.id, role: MemberRole.TITULAR },
    });
  }

  // Visitas de ejemplo de los últimos 14 días (para historial y métricas), solo si no hay ninguna
  if ((await prisma.visit.count({ where: { buildingId: building.id } })) === 0) {
    const device = await prisma.device.upsert({
      where: { id: 'seed-device-0001' },
      update: {},
      create: { id: 'seed-device-0001', userAgent: 'seed' },
    });
    const units = await prisma.unit.findMany({ where: { buildingId: building.id } });
    const statuses: VisitStatus[] = ['ANSWERED', 'ANSWERED', 'ANSWERED', 'MISSED', 'MISSED', 'REJECTED', 'CANCELLED'];
    const types: CallType[] = ['VOICE', 'VIDEO', 'VIDEO', 'RING'];
    let n = 0;
    for (let d = 13; d >= 0; d--) {
      const perDay = 1 + ((d * 7) % 5);
      for (let i = 0; i < perDay; i++, n++) {
        const startedAt = new Date(Date.now() - d * 86_400_000 - (i * 2 + 1) * 3_600_000);
        const status = statuses[n % statuses.length];
        await prisma.visit.create({
          data: {
            buildingId: building.id,
            unitId: units[n % units.length].id,
            deviceId: device.id,
            type: types[n % types.length],
            status,
            startedAt,
            answeredAt: status === 'ANSWERED' ? new Date(startedAt.getTime() + 8_000) : null,
            endedAt: new Date(startedAt.getTime() + 60_000),
            distanceMeters: 5 + (n % 30),
            doorOpened: status === 'ANSWERED' && n % 2 === 0,
          },
        });
      }
    }
  }

  console.log(`Seed listo. Contraseña de todos los usuarios de prueba: ${TEST_PASSWORD}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
