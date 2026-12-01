# Portero virtual con QR · Grupo 26

Portero virtual para edificios sin portero eléctrico. El visitante escanea un QR en la entrada,
elige la unidad y llama por voz o video desde el navegador. El residente atiende desde su celular.
Solo se puede llamar dentro del radio del edificio, verificado por geolocalización.

UTN · Facultad Regional Bahía Blanca

**Demo en línea:** <https://portero-qr-g26-web.onrender.com/>

## Equipo

| Integrante                     | Área                                                          |
| ------------------------------ | ------------------------------------------------------------- |
| Joaquín Robles                 | Plataforma y administración (módulos 01, 07, 09, deploy)      |
| Juan Manuel García Amado       | Llamadas y apertura remota (módulo 03)                        |
| Owen Braggi Bamberger Carrasco | Visitante, residente y seguridad (módulos 02, 04, 05, 06, 08) |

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

#### En tu máquina

Los crea `pnpm --filter api db:seed`. Todos tienen la contraseña **`Portero2026!`**.

| Usuario                        | Perfil                                                         | Qué puede hacer                                                                |
| ------------------------------ | -------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `admin@portero.local`          | Administrador del sistema                                      | Edificios, usuarios y métricas de la plataforma (`/plataforma`)                |
| `administracion@portero.local` | Administración del Edificio Alsina                             | Unidades, residentes, ubicación, cartel QR, cerradura y comunicados (`/admin`) |
| `residente1@portero.local`     | Residente, titular del 1° A (Lucía Fernández)                  | Atiende llamadas y abre la puerta (`/residente`)                               |
| `residente2@portero.local`     | Residente, titular del 2° B (Martín Gómez, alias "Familia G.") | Igual que el anterior                                                          |

El seed también carga las unidades de PB a 3° (A y B) y visitas de ejemplo de los últimos 14 días.

#### En la demo en línea

En <https://portero-qr-g26-web.onrender.com/>. Todos tienen la contraseña **`portero2026!`** (en minúscula).

| Usuario                             | Perfil                                                         | Qué puede hacer                                                                |
| ----------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `admin@portero.local`               | Administrador del sistema                                      | Edificios, usuarios y métricas de la plataforma (`/plataforma`)                |
| `administracion@demo.portero.local` | Administración del Edificio de demostración                    | Unidades, residentes, ubicación, cartel QR, cerradura y comunicados (`/admin`) |
| `residente1@demo.portero.local`     | Residente, titular del 1° A (Lucía Fernández)                  | Atiende llamadas y abre la puerta (`/residente`)                               |
| `residente2@demo.portero.local`     | Residente, titular del 2° B (Martín Gómez, alias "Familia G.") | Igual que el anterior                                                          |

Los crea la API al arrancar (`seed-initial`), junto con las unidades de PB a 4° (A, B y C) y un comunicado.
Cómo se configuran: ver [`DEPLOY.md`](DEPLOY.md#a3-servicios-en-render).

### Probar la API con Postman

Importar [`docs/postman/portero-qr.postman_collection.json`](docs/postman/portero-qr.postman_collection.json).
La petición **Ingresar** guarda el token solo y el resto lo usa. Más detalle en [`docs/postman/README.md`](docs/postman/README.md).

## Calidad

```sh
pnpm lint        # ESLint en la API y la web
pnpm typecheck   # TypeScript sin compilar
pnpm test        # tests unitarios de la API (jest)
pnpm --filter web test:e2e   # tests de pantalla (Playwright), con la API, la web y docker levantados
```

Los tests de pantalla usan el Edge instalado en Windows. En otro sistema:
`pnpm --filter web exec playwright install chromium` y correrlos con `E2E_BROWSER=chromium`.

## Probar la API

- Colección de Postman: ver [Probar la API con Postman](#probar-la-api-con-postman).
- Todas las respuestas tienen la forma `{ msg, code, data }` (ver `CONTRATO.md` §4).
- Los listados aceptan `?page=1&limit=10&sortBy=campo&order=asc|desc&q=texto` y los reportes se bajan con
  `/export?format=xlsx|pdf|csv`.

## Probar el portero en tu máquina

1. Entrar como `administracion@portero.local`, abrir **Cartel QR** y copiar el enlace (`/q/...`).
2. Abrirlo en otra ventana. La ubicación del navegador tiene que estar cerca del edificio de prueba
   (Alsina 65, Bahía Blanca): en Chrome, DevTools → Sensors → Location → `-38.71825, -62.26630`.
3. En otra ventana, entrar como `residente1@portero.local` en `/residente` para atender.
4. Pases de invitado del seed para probar "Tengo un pase de invitado": `MARTA2` (1° A) y `JPB7NC` (2° B).

Desde un celular hace falta HTTPS: la cámara, el micrófono, la ubicación y las notificaciones no
funcionan con `http://` salvo en `localhost`.

## Ramas

- `main`: lo que se presenta. Solo recibe merges desde `dev`.
- `dev`: integración. Cada noche se unen acá las ramas personales y se prueba.
- `feature/<apellido>`: rama de trabajo de cada integrante, sale de `dev`.

## Documentación

- [`CONTRATO.md`](CONTRATO.md): endpoints, eventos y modelo de datos.
- [`docs/diagrama-er.png`](docs/diagrama-er.png) / [`.pdf`](docs/diagrama-er.pdf): diagrama entidad-relación.

## Deploy

En producción corre en **Render + Neon** y se despliega solo con cada push a `main`:

- Web: <https://portero-qr-g26-web.onrender.com>
- API: <https://portero-qr-g26-api.onrender.com/api/health>

Ver [`DEPLOY.md`](DEPLOY.md): cómo crear los servicios, el respaldo diario con GitHub Actions y la alternativa en un VPS propio.

## Stack

Next.js (PWA) · NestJS · PostgreSQL + Prisma · Socket.IO · WebRTC + coturn · Web Push · MQTT · Docker Compose
