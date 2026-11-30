// Datos iniciales de producción. Corre solo al arrancar el contenedor de la API, después de las migraciones.
// Nunca borra ni pisa nada: si un dato ya existe, lo deja como está (tampoco cambia contraseñas).
//
//   Producción:  automático (CMD del Dockerfile). A mano: docker compose -f docker-compose.prod.yml exec api node dist/cli/seed-initial.js
//   Desarrollo:  pnpm --filter api exec ts-node src/cli/seed-initial.ts
//
// Variables (en .env.prod):
//   INITIAL_ADMIN_EMAIL     correo del administrador del sistema. Vacío = no se crea.
//   INITIAL_ADMIN_NAME      nombre (opcional)
//   INITIAL_ADMIN_PASSWORD  contraseña. Vacía = se genera una y se muestra una sola vez en el log.
//   SEED_DEMO=true          crea además un edificio de demostración con unidades, administración y residentes.
//   DEMO_PASSWORD           contraseña de los usuarios de la demo. Vacía = se genera y se muestra en el log.
//   DEMO_EMAIL_DOMAIN       dominio de los correos de la demo (por defecto, demo.portero.local)

import { DisplayMode, MemberRole, PrismaClient, Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { randomBytes } from 'crypto';

const prisma = new PrismaClient();
const DEMO_BUILDING = 'Edificio de demostración';

const env = (name: string) => (process.env[name] ?? '').trim();
const newPassword = () => randomBytes(12).toString('base64url');

/** Crea el usuario solo si no existe. Devuelve el usuario y si fue creado ahora. */
async function ensureUser(data: { email: string; name: string; role: Role; buildingId: string | null; password: string }) {
  const existing = await prisma.user.findUnique({ where: { email: data.email } });
  if (existing) return { user: existing, created: false };
  const user = await prisma.user.create({
    data: {
      email: data.email,
      name: data.name,
      role: data.role,
      buildingId: data.buildingId,
      passwordHash: await bcrypt.hash(data.password, 10),
    },
  });
  return { user, created: true };
}

async function seedAdmin() {
  const email = env('INITIAL_ADMIN_EMAIL').toLowerCase();
  if (!email) {
    console.log('[seed] INITIAL_ADMIN_EMAIL vacío: no se crea el administrador del sistema.');
    return;
  }
  const given = env('INITIAL_ADMIN_PASSWORD');
  if (given && given.length < 8) throw new Error('INITIAL_ADMIN_PASSWORD tiene que tener al menos 8 caracteres');
  const password = given || newPassword();

  const { created } = await ensureUser({
    email,
    name: env('INITIAL_ADMIN_NAME') || 'Administrador del sistema',
    role: Role.SYSTEM_ADMIN,
    buildingId: null,
    password,
  });
  if (!created) return console.log(`[seed] El administrador ${email} ya existe, no se toca.`);
  console.log(`[seed] Administrador del sistema creado: ${email}`);
  if (!given) console.log(`[seed] Contraseña generada (cambiala al ingresar): ${password}`);
}

async function seedDemo() {
  if (env('SEED_DEMO').toLowerCase() !== 'true') return;

  const domain = env('DEMO_EMAIL_DOMAIN') || 'demo.portero.local';
  const given = env('DEMO_PASSWORD');
  if (given && given.length < 8) throw new Error('DEMO_PASSWORD tiene que tener al menos 8 caracteres');
  const password = given || newPassword();

  let building = await prisma.building.findFirst({ where: { name: DEMO_BUILDING } });
  if (building) {
    console.log(`[seed] "${DEMO_BUILDING}" ya existe, no se toca.`);
    return;
  }

  building = await prisma.building.create({
    data: {
      name: DEMO_BUILDING,
      address: 'Alsina 65, Bahía Blanca',
      latitude: -38.718318,
      longitude: -62.266348,
      radiusMeters: 50,
      lockType: 'MQTT_RELAY',
    },
  });

  const floors = ['PB', '1', '2', '3', '4'];
  const numbers = ['A', 'B', 'C'];
  await prisma.unit.createMany({
    data: floors.flatMap((floor) => numbers.map((number) => ({ buildingId: building.id, floor, number }))),
    skipDuplicates: true,
  });

  const created: string[] = [];
  const admin = await ensureUser({
    email: `administracion@${domain}`,
    name: 'Administración de la demo',
    role: Role.BUILDING_ADMIN,
    buildingId: building.id,
    password,
  });
  if (admin.created) created.push(admin.user.email);

  const residents = [
    { email: `residente1@${domain}`, name: 'Lucía Fernández', floor: '1', number: 'A', mode: DisplayMode.NAME, alias: null },
    { email: `residente2@${domain}`, name: 'Martín Gómez', floor: '2', number: 'B', mode: DisplayMode.ALIAS, alias: 'Familia G.' },
  ];
  for (const r of residents) {
    const { user, created: isNew } = await ensureUser({
      email: r.email,
      name: r.name,
      role: Role.RESIDENT,
      buildingId: building.id,
      password,
    });
    if (isNew) created.push(user.email);
    const unit = await prisma.unit.update({
      where: { buildingId_floor_number: { buildingId: building.id, floor: r.floor, number: r.number } },
      data: {
        displayMode: r.mode,
        displayName: r.mode === DisplayMode.NAME ? r.name : null,
        alias: r.alias,
      },
    });
    await prisma.unitMember.upsert({
      where: { unitId_userId: { unitId: unit.id, userId: user.id } },
      update: {},
      create: { unitId: unit.id, userId: user.id, role: MemberRole.TITULAR },
    });
  }

  await prisma.announcement.create({
    data: {
      buildingId: building.id,
      authorId: admin.user.id,
      title: 'Bienvenidos al portero virtual',
      body: 'Desde ahora las visitas llaman escaneando el código QR de la entrada. Cualquier duda, escribinos.',
    },
  });

  console.log(`[seed] "${DEMO_BUILDING}" creado con ${floors.length * numbers.length} unidades.`);
  if (created.length) {
    console.log(`[seed] Usuarios de la demo: ${created.join(', ')}`);
    if (!given) console.log(`[seed] Contraseña generada para la demo: ${password}`);
  }
}

async function main() {
  await seedAdmin();
  await seedDemo();
}

main()
  .catch((e) => {
    console.error('[seed] Error:', e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
