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
cp apps/api/sample.env apps/api/.env      # y completar JWT_SECRET / QR_SECRET
pnpm --filter api db:migrate              # crea las tablas
pnpm --filter api db:seed                 # datos de prueba
pnpm dev                                  # API en :4000 y web en :3000
```

- Web: http://localhost:3000 · API: http://localhost:4000/api/health
- Correos de prueba (invitaciones, recuperación): http://localhost:8025
- Variables: `apps/api/sample.env` (API) y `apps/web/sample.env` (web, opcional en desarrollo)
- El captcha de desarrollo usa las claves de prueba de Google: aparece la casilla y cualquier respuesta vale.

### Usuarios de prueba

Los crea `pnpm --filter api db:seed`. Todos tienen la contraseña **`Portero2026!`**.

| Usuario | Perfil | Qué puede hacer |
| --- | --- | --- |
| `admin@portero.local` | Administrador del sistema | Edificios, usuarios y métricas de la plataforma (`/plataforma`) |
| `administracion@portero.local` | Administración del Edificio Alsina | Unidades, residentes, ubicación, cartel QR, cerradura y comunicados (`/admin`) |
| `residente1@portero.local` | Residente, titular del 1° A (Lucía Fernández) | Atiende llamadas y abre la puerta (`/residente`) |
| `residente2@portero.local` | Residente, titular del 2° B (Martín Gómez, alias "Familia G.") | Igual que el anterior |

El seed también carga las unidades de PB a 3° (A y B) y visitas de ejemplo de los últimos 14 días.
Para producción hay otros datos iniciales: ver [`DEPLOY.md`](DEPLOY.md#4-levantar).

### Probar la API con Postman

Importar [`docs/postman/portero-qr.postman_collection.json`](docs/postman/portero-qr.postman_collection.json).
La petición **Ingresar** guarda el token solo y el resto lo usa. Más detalle en [`docs/postman/README.md`](docs/postman/README.md).

## Ramas

- `main`: lo que se presenta. Solo recibe merges desde `dev`.
- `dev`: integración. Cada noche se unen acá las ramas personales y se prueba.
- `feature/<apellido>`: rama de trabajo de cada integrante, sale de `dev`.

## Documentación

- [`CONTRATO.md`](CONTRATO.md): endpoints, eventos y modelo de datos.
- [`docs/diagrama-er.png`](docs/diagrama-er.png) / [`.pdf`](docs/diagrama-er.pdf): diagrama entidad-relación.

## Deploy

Ver [`DEPLOY.md`](DEPLOY.md): VPS con Docker Compose, HTTPS automático con Caddy y respaldo diario.

## Stack

Next.js (PWA) · NestJS · PostgreSQL + Prisma · Socket.IO · WebRTC + coturn · Web Push · MQTT · Docker Compose
