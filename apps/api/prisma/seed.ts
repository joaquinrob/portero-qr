// Datos de prueba para desarrollo. Correr con: pnpm --filter api db:seed
// Es idempotente: se puede correr varias veces sin duplicar nada.
//
// Usuarios (todos con la contraseña de prueba de abajo):
//   admin@portero.local        Administrador del sistema
//   administracion@portero.local  Administración del Edificio Alsina
//   residente1@portero.local   Titular del 1° A
//   residente2@portero.local   Titular del 2° B
//
// Pases de invitado para probar desde el portero: MARTA2 (vigente, 1° A), JPB7NC (vigente, 2° B),
// VJX9KT (empieza mañana) y SQF4HW (ya usado). El 2° B tiene "no molestar" de 23:00 a 07:00.
//
// Puertas (Módulo 03): Entrada principal (la de las llamadas), Cochera y Puerta de servicio (desactivada),
// cada una con su tópico MQTT. Se pueden probar con el simulador de cerradura (/simulador/cerradura).

import { CallType, DisplayMode, DoorOpenSource, MemberRole, PrismaClient, Role, VisitStatus } from '@prisma/client';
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

  await seedResidentData(building.id);
  await seedDoors(building.id);

  console.log(`Seed listo. Contraseña de todos los usuarios de prueba: ${TEST_PASSWORD}`);
}

/**
 * Pases de invitado, mensajes dejados, "no molestar", un dispositivo bloqueado y un reporte de abuso
 * Se crean una sola vez (si todavía no existe el pase MARTA2).
 */
async function seedResidentData(buildingId: string) {
  const unitOf = (floor: string, number: string) =>
    prisma.unit.findUniqueOrThrow({ where: { buildingId_floor_number: { buildingId, floor, number } } });
  const [unit1A, unit2B] = await Promise.all([unitOf('1', 'A'), unitOf('2', 'B')]);
  if (await prisma.guestPass.findUnique({ where: { code: 'MARTA2' } })) return;

  const lucia = await prisma.user.findUniqueOrThrow({ where: { email: 'residente1@portero.local' } });
  const martin = await prisma.user.findUniqueOrThrow({ where: { email: 'residente2@portero.local' } });
  const now = Date.now();
  const hours = (h: number) => new Date(now + h * 3_600_000);

  // Códigos fijos para poder probarlos desde el portero
  await prisma.guestPass.createMany({
    data: [
      { unitId: unit1A.id, createdById: lucia.id, guestName: 'Marta (mamá)', code: 'MARTA2', validFrom: hours(-1), validTo: hours(6) },
      { unitId: unit1A.id, createdById: lucia.id, guestName: 'Electricista', code: 'VJX9KT', validFrom: hours(20), validTo: hours(24) },
      {
        unitId: unit1A.id,
        createdById: lucia.id,
        guestName: 'Sofía (cumpleaños)',
        code: 'SQF4HW',
        validFrom: hours(-170),
        validTo: hours(-165),
        usedAt: hours(-169),
      },
      { unitId: unit2B.id, createdById: martin.id, guestName: 'Juan Pablo', code: 'JPB7NC', validFrom: hours(-2), validTo: hours(48) },
    ],
  });

  await prisma.unit.update({ where: { id: unit2B.id }, data: { dndEnabled: true, dndStart: '23:00', dndEnd: '07:00' } });

  await prisma.message.createMany({
    data: [
      { unitId: unit1A.id, kind: 'LEFT_MESSAGE', sender: 'VISITOR', text: 'Paquete de Mercado Libre, lo dejé con el vecino del PB A', createdAt: hours(-3) },
      { unitId: unit1A.id, kind: 'LEFT_MESSAGE', sender: 'VISITOR', text: 'Pasé a leer el medidor del gas, vuelvo el jueves', createdAt: hours(-30), readAt: hours(-29) },
    ],
  });

  // Un dispositivo que tocó el timbre del 2° B varias veces de madrugada: bloqueado y reportado
  const prankster = await prisma.device.upsert({
    where: { id: 'seed-device-0002' },
    update: {},
    create: { id: 'seed-device-0002', userAgent: 'Mozilla/5.0 (Linux; Android 14) Mobile Safari/537.36' },
  });
  const admin = await prisma.user.findUniqueOrThrow({ where: { email: 'administracion@portero.local' } });
  let lastVisitId = '';
  for (let i = 0; i < 4; i++) {
    const startedAt = hours(-50 + i * 0.1);
    const visit = await prisma.visit.create({
      data: {
        buildingId,
        unitId: unit2B.id,
        deviceId: prankster.id,
        type: 'RING',
        status: 'MISSED',
        startedAt,
        endedAt: new Date(startedAt.getTime() + 30_000),
        distanceMeters: 12 + i,
      },
    });
    lastVisitId = visit.id;
  }
  await prisma.deviceBlock.create({
    data: { deviceId: prankster.id, buildingId, reason: 'Timbre en broma de madrugada', createdById: admin.id },
  });
  await prisma.abuseReport.create({
    data: {
      buildingId,
      deviceId: prankster.id,
      visitId: lastVisitId,
      reportedById: martin.id,
      reason: 'Tocaron el timbre cuatro veces seguidas a las 3 de la mañana y no dijeron nada',
    },
  });
}

/** Puertas del edificio y algunas aperturas de ejemplo para la ficha. Las aperturas se crean una sola vez. */
async function seedDoors(buildingId: string) {
  const base = `portero/edificio/${buildingId}`;
  const doors = [
    { name: 'Entrada principal', location: 'Planta baja, sobre la calle Alsina', mqttTopic: `${base}/cerradura`, openSeconds: 5, isMain: true, active: true },
    { name: 'Cochera', location: 'Portón del subsuelo', mqttTopic: `${base}/puerta/cochera`, openSeconds: 15, isMain: false, active: true },
    { name: 'Puerta de servicio', location: 'Pasillo del fondo', mqttTopic: `${base}/puerta/servicio`, openSeconds: 5, isMain: false, active: false },
  ];
  const ids: string[] = [];
  for (const d of doors) {
    // Si la migración ya creó la Entrada principal con otro tópico, se respeta el que tiene
    const door = await prisma.door.upsert({
      where: { buildingId_name: { buildingId, name: d.name } },
      update: {},
      create: { buildingId, ...d },
    });
    ids.push(door.id);
  }

  if (await prisma.doorOpenEvent.count({ where: { doorId: { in: ids.slice(1) } } })) return;
  const [lucia, martin] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { email: 'residente1@portero.local' } }),
    prisma.user.findUniqueOrThrow({ where: { email: 'residente2@portero.local' } }),
  ]);
  const admin = await prisma.user.findUniqueOrThrow({ where: { email: 'administracion@portero.local' } });
  const HOUR = 60 * 60 * 1000;
  const samples = [
    { door: 0, user: lucia.id, source: DoorOpenSource.RESIDENT_APP, hoursAgo: 3 },
    { door: 1, user: martin.id, source: DoorOpenSource.RESIDENT_APP, hoursAgo: 5 },
    { door: 1, user: lucia.id, source: DoorOpenSource.RESIDENT_APP, hoursAgo: 26 },
    { door: 0, user: martin.id, source: DoorOpenSource.RESIDENT_APP, hoursAgo: 50 },
    { door: 1, user: admin.id, source: DoorOpenSource.ADMIN, hoursAgo: 72 },
    { door: 2, user: admin.id, source: DoorOpenSource.ADMIN, hoursAgo: 24 * 40 },
  ];
  for (const s of samples) {
    await prisma.doorOpenEvent.create({
      data: {
        buildingId,
        doorId: ids[s.door],
        doorName: doors[s.door].name,
        userId: s.user,
        source: s.source,
        confirmed: s.hoursAgo !== 50,
        createdAt: new Date(Date.now() - s.hoursAgo * HOUR),
      },
    });
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
