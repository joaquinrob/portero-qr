// Datos de prueba para desarrollo. Correr con: pnpm --filter api db:seed
// Es idempotente: se puede correr varias veces sin duplicar nada.
//
// Usuarios (todos con la contraseña de prueba de abajo):
//   admin@portero.local        Administrador del sistema
//   administracion@portero.local  Administración del Edificio Alsina
//   residente1@portero.local   Titular del 1° A
//   residente2@portero.local   Titular del 2° B

import { PrismaClient, Role, DisplayMode, MemberRole } from '@prisma/client';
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

  console.log(`Seed listo. Contraseña de todos los usuarios de prueba: ${TEST_PASSWORD}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
