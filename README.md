# Portero virtual con QR · Grupo 26

Portero virtual para edificios sin portero eléctrico. El visitante escanea un QR en la entrada,
elige la unidad y llama por voz o video desde el navegador. El residente atiende desde su celular.
Solo se puede llamar dentro del radio del edificio, verificado por geolocalización.

UTN · Facultad Regional Bahía Blanca

## Equipo

| Integrante | Área |
| --- | --- |
| Joaquín Robles | Plataforma y administración (módulos 01, 07, 09, deploy) |
| Juan Manuel García Amado | Llamadas y apertura remota (módulo 03) |
| Owen Braggi Bamberger Carrasco | Visitante, residente y seguridad (módulos 02, 04, 05, 06, 08) |

Antes de pedirle código a la IA, pegale [`CONTRATO.md`](CONTRATO.md) y `apps/api/prisma/schema.prisma`.

## Correr en tu máquina

Requisitos: Node 20+, pnpm 10 y Docker Desktop.

```sh
pnpm install
docker compose up -d                      # Postgres, Mailpit y Mosquitto
cp apps/api/.env.example apps/api/.env    # y completar JWT_SECRET / QR_SECRET
pnpm --filter api db:migrate              # crea las tablas
pnpm --filter api db:seed                 # datos de prueba
pnpm dev                                  # API en :4000 y web en :3000
```

- Web: http://localhost:3000 · API: http://localhost:4000/api/health
- Correos de prueba (invitaciones, recuperación): http://localhost:8025
- Usuarios de prueba: ver el encabezado de `apps/api/prisma/seed.ts`

## Ramas

- `main`: lo que se presenta. Solo recibe merges desde `dev`.
- `dev`: integración. Cada noche se unen acá las ramas personales y se prueba.
- `feature/<apellido>`: rama de trabajo de cada integrante, sale de `dev`.

## Deploy

Ver [`DEPLOY.md`](DEPLOY.md): VPS con Docker Compose, HTTPS automático con Caddy y respaldo diario.

## Stack

Next.js (PWA) · NestJS · PostgreSQL + Prisma · Socket.IO · WebRTC + coturn · Web Push · MQTT · Docker Compose
