// Crea (o actualiza) un administrador del sistema. Se usa una sola vez al poner en marcha el servidor.
//
//   Desarrollo:  pnpm --filter api exec ts-node src/cli/create-admin.ts correo@dominio "Nombre"
//   Producción:  docker compose -f docker-compose.prod.yml exec api node dist/cli/create-admin.js correo@dominio "Nombre"
//
// La contraseña se pide por la variable ADMIN_PASSWORD; si no está, se genera una aleatoria y se muestra una vez.

import { PrismaClient, Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { randomBytes } from 'crypto';

async function main() {
  const [emailArg, nameArg] = process.argv.slice(2);
  const email = emailArg?.trim().toLowerCase();
  if (!email || !email.includes('@')) {
    console.error('Uso: create-admin <correo> [nombre]');
    process.exit(1);
  }
  const name = nameArg?.trim() || 'Administrador del sistema';
  const generated = !process.env.ADMIN_PASSWORD;
  const password = process.env.ADMIN_PASSWORD || randomBytes(12).toString('base64url');
  if (password.length < 8) {
    console.error('ADMIN_PASSWORD tiene que tener al menos 8 caracteres');
    process.exit(1);
  }

  const prisma = new PrismaClient();
  const passwordHash = await bcrypt.hash(password, 10);
  await prisma.user.upsert({
    where: { email },
    update: { role: Role.SYSTEM_ADMIN, buildingId: null, passwordHash, active: true, name },
    create: { email, name, role: Role.SYSTEM_ADMIN, passwordHash },
  });
  await prisma.$disconnect();

  console.log(`Administrador del sistema listo: ${email}`);
  if (generated) console.log(`Contraseña generada (cambiala al ingresar): ${password}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
