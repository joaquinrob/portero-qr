# CONTRATO · Portero virtual con QR (Grupo 26)

## 1. Estructura del repo

```
apps/
  api/   NestJS + Prisma (puerto 4000, prefijo /api)
  web/   Next.js App Router + PWA (puerto 3000)
infra/   Caddy, Mosquitto, scripts de respaldo
docker-compose.yml        desarrollo (Postgres, Mailpit, Mosquitto)
docker-compose.prod.yml   VPS (Caddy con HTTPS, api, web, postgres, respaldo diario)
```

- Gestor de paquetes: **pnpm** (workspace). Nada de npm/yarn.
- Idioma: código en inglés (nombres de variables, modelos), textos de la interfaz en español.
- Fechas: siempre ISO 8601 en UTC en la API. La web las muestra en `America/Argentina/Buenos_Aires`.

## 2. Perfiles (`Role`)

| Role             | Quién                                                     | Entra con          |
| ---------------- | --------------------------------------------------------- | ------------------ |
| `SYSTEM_ADMIN`   | Administrador del sistema                                 | email + contraseña |
| `BUILDING_ADMIN` | Administración de un edificio (`user.buildingId`)         | email + contraseña |
| `RESIDENT`       | Residente, miembro de una unidad (`UnitMember`)           | email + contraseña |
| _(visitante)_    | Sin cuenta. Se identifica con `deviceId` + `visitorToken` | QR + ubicación     |

## 3. Autenticación

- Login → `{ accessToken, user }`. JWT HS256 firmado con `JWT_SECRET`, vence en `JWT_EXPIRES_IN` (por defecto `7d`).
- Payload del JWT de usuario: `{ sub: userId, role, buildingId | null }`.
- La web guarda el token en `localStorage` (`portero.token`) y lo manda en `Authorization: Bearer <token>`.
- Contraseñas con **bcrypt** (10 rondas). Mínimo 8 caracteres.
- Tokens de invitación y recuperación: 32 bytes aleatorios en base64url; en la base se guarda solo el **sha256**.
  Invitación vence a los 7 días, recuperación a los 60 minutos.
- **Visitante**: `POST /api/public/validate` devuelve un `visitorToken` (JWT, 15 min) con payload
  `{ sub: deviceId, kind: "visitor", buildingId, lat, lng, dist }`. Se usa en los endpoints `/public/*` y en Socket.IO.
  `lat`, `lng` y `dist` (metros a la entrada) son la ubicación validada: el gateway la guarda en cada `Visit`.

En la API los guards son **globales**: toda ruta exige login salvo que tenga `@Public()`.

```ts
@Roles(Role.BUILDING_ADMIN)                       // solo ese perfil
someHandler(@CurrentUser() user: AuthUser) {}     // AuthUser = { id, role, buildingId }

@AllowVisitor()                                   // acepta el visitorToken
visitorHandler(@CurrentVisitor() v: AuthVisitor) {} // AuthVisitor = { deviceId, buildingId }

@Public()                                         // sin login
```

Todo vive en `apps/api/src/auth/decorators.ts`. Para el edificio del usuario usar
`requireBuilding(user)` de `apps/api/src/common/building-scope.ts`.
El guard relee el usuario de la base en cada request: una cuenta desactivada o de un edificio
dado de baja queda afuera al instante.

El visitorToken lo emite `PorteroService.validate()` en `apps/api/src/portero/` (Módulo 02).

## 4. Formato de respuestas y errores

Todas las respuestas HTTP tienen la misma forma (`HttpResponseInterceptor` y `HttpExceptionFilter`,
globales en `apps/api/src/common/`, registrados en `main.ts`). Los controladores devuelven el objeto
directamente; el envoltorio lo agrega el interceptor.

```jsonc
// 2xx
{ "msg": "Ok", "code": 200, "data": { /* objeto o lista */ } }
// 4xx / 5xx
{ "msg": "Mensaje en español, apto para mostrar", "code": 403, "error": "Forbidden", "data": null }
```

- Listas paginadas: `data` = `{ items, total, page, pageSize }`. Los listados del Módulo 02/04/05/06/08 aceptan
  `?page=1&limit=10&sortBy=campo&order=asc|desc&q=texto` (`ListQuery` en `apps/api/src/common/pagination.ts`, `limit` máx. 100).
- Los errores de validación (`class-validator`) llegan unidos en `msg`. Un 500 nunca expone el detalle.
- Algunos errores agregan campos al lado de `msg`, por ejemplo `reason` en `POST /public/validate`.
- Las exportaciones (`/export?format=xlsx|pdf|csv`) devuelven el archivo, sin envoltorio (`StreamableFile`).
- Socket.IO no cambia: sus acks siguen siendo `{ ok }` / `{ error }`.
- Web: `api()` de `apps/web/src/lib/api.ts` ya devuelve `data` y tira `ApiError(msg, status, reason)`.
- Validación con `class-validator` en DTOs (`ValidationPipe` global con `whitelist: true`).

## 5. Token del cartel QR (Módulo 07, lo usa el Módulo 02)

```
token = `${buildingId}.${qrVersion}.${firma}`
firma = base64url(HMAC_SHA256(QR_SECRET, `${buildingId}.${qrVersion}`)).slice(0, 22)
URL del cartel = `${PUBLIC_WEB_URL}/q/${token}`
```

- Regenerar el cartel incrementa `Building.qrVersion` → todos los carteles anteriores dejan de valer.
- Validar: `QrService.verify(token)` en `apps/api/src/buildings/qr.service.ts` devuelve el `Building` o lanza
  `UnauthorizedException('El código QR no es válido o fue reemplazado')`. Comparación en tiempo constante.

## 6. Endpoints REST (prefijo `/api`)

Leyenda de dueño: **J** = Joaquín, **JM** = Juan Manuel, **O** = Owen.

### Acceso · Módulo 01 (J)

| Método | Ruta                         | Perfil            | Cuerpo → Respuesta                                                             |
| ------ | ---------------------------- | ----------------- | ------------------------------------------------------------------------------ |
| GET    | `/auth/captcha`              | público           | → `{ enabled, siteKey }` (clave pública de reCAPTCHA para la web)              |
| POST   | `/auth/login`                | público + captcha | `{ email, password, captchaToken }` → `{ accessToken, user }`                  |
| GET    | `/auth/me`                   | logueado          | → `user` (+ `building`, `units`)                                               |
| POST   | `/auth/change-password`      | logueado          | `{ currentPassword, newPassword }` → `{ ok }`                                  |
| POST   | `/auth/forgot-password`      | público + captcha | `{ email, captchaToken }` → `{ ok }` (siempre ok, no revela si existe)         |
| POST   | `/auth/reset-password`       | público           | `{ token, password }` → `{ ok }`                                               |
| GET    | `/invitations/:token`        | público           | → `{ email, name, role, building, unit }`                                      |
| POST   | `/invitations/:token/accept` | público + captcha | `{ password, name?, captchaToken }` → `{ accessToken, user }` (es el registro) |

**Captcha:** reCAPTCHA v2. Los endpoints marcados con _captcha_ llevan `@UseGuards(RecaptchaGuard)` y el DTO extiende
`CaptchaDto` (`apps/api/src/auth/`). En la web, `<Captcha onChange onReady />` de `components/Captcha.tsx`.
En desarrollo se usan las claves de prueba de Google (aceptan cualquier token, por ejemplo `"postman"`).

### Edificio · Módulo 07 (J) — perfil `BUILDING_ADMIN` (sobre su propio edificio)

| Método | Ruta                                           | Cuerpo → Respuesta                                                                                                                    |
| ------ | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/admin/building`                              | → `Building` con contadores                                                                                                           |
| GET    | `/admin/building/calls?days=7\|30\|90`         | → `{ days, totals: { total, answered, missed }, daily: [{ day, total, answered, missed }] }`                                          |
| PATCH  | `/admin/building`                              | `{ name?, address? }`                                                                                                                 |
| PATCH  | `/admin/building/location`                     | `{ latitude, longitude, radiusMeters }` (radio 10–500 m)                                                                              |
| PATCH  | `/admin/building/lock`                         | `{ lockType, lockOpenSeconds, mqttTopic? }`                                                                                           |
| GET    | `/admin/building/qr`                           | → `{ url, token, qrVersion, regeneratedAt, svg }`                                                                                     |
| POST   | `/admin/building/qr/regenerate`                | → igual que GET, con versión nueva                                                                                                    |
| GET    | `/admin/units?q=&page=1&limit=10`              | → `{ items: Unit[], total, page, pageSize }` con miembros e invitaciones pendientes                                                   |
| GET    | `/admin/units/export?format=xlsx\|pdf\|csv&q=` | todas las unidades que coinciden con `q` → archivo `unidades-AAAA-MM-DD.ext` (residentes, invitaciones, visitas 30 días, no molestar) |
| GET    | `/admin/units/:id`                             | ficha: `Unit` + miembros, invitaciones, `stats` (total y últimos 30 días) y `recentVisits` (10)                                       |
| POST   | `/admin/units`                                 | `{ floor, number }`                                                                                                                   |
| POST   | `/admin/units/bulk`                            | `{ floors: string[], numbers: string[] }` → crea todas las combinaciones                                                              |
| PATCH  | `/admin/units/:id`                             | `{ floor?, number? }`                                                                                                                 |
| DELETE | `/admin/units/:id`                             |                                                                                                                                       |
| POST   | `/admin/units/:id/invitations`                 | `{ email, name, memberRole }` → `Invitation` (manda correo)                                                                           |
| DELETE | `/admin/units/:id/members/:userId`             | quita al residente de la unidad                                                                                                       |
| GET    | `/admin/invitations`                           | → pendientes del edificio                                                                                                             |
| POST   | `/admin/invitations/:id/resend`                | nuevo token y nuevo correo                                                                                                            |
| DELETE | `/admin/invitations/:id`                       | revoca                                                                                                                                |
| GET    | `/admin/announcements`                         | → `Announcement[]`                                                                                                                    |
| POST   | `/admin/announcements`                         | `{ title, body, sendEmail? }`                                                                                                         |
| DELETE | `/admin/announcements/:id`                     |                                                                                                                                       |
| GET    | `/announcements`                               | perfil `RESIDENT` → comunicados de su edificio                                                                                        |

### Plataforma · Módulo 09 (J) — perfil `SYSTEM_ADMIN`

| Método | Ruta                               | Cuerpo → Respuesta                                                                      |
| ------ | ---------------------------------- | --------------------------------------------------------------------------------------- |
| GET    | `/platform/buildings?q=`           | → `Building[]` con contadores                                                           |
| POST   | `/platform/buildings`              | `{ name, address, adminEmail, adminName }` → crea edificio e invita a su administración |
| GET    | `/platform/buildings/:id`          | detalle + administradores                                                               |
| PATCH  | `/platform/buildings/:id`          | `{ name?, address?, active? }`                                                          |
| POST   | `/platform/buildings/:id/admins`   | `{ email, name }` → invita otro administrador                                           |
| GET    | `/platform/users?q=&role=&page=`   | paginado                                                                                |
| PATCH  | `/platform/users/:id`              | `{ role?, active?, name? }`                                                             |
| GET    | `/platform/metrics?from=&to=`      | → `{ totals, perBuilding, daily }`: llamadas, atendidas, perdidas, aperturas            |
| POST   | `/platform/invitations/:id/resend` | reenvía invitación de administración                                                    |
| DELETE | `/platform/invitations/:id`        | anula invitación de administración                                                      |

Las invitaciones se crean siempre con `InvitationsService.create()` (global, en `apps/api/src/invitations/`).
El Módulo 04 lo usa para sumar convivientes con `role: RESIDENT, memberRole: CONVIVIENTE`.

### Portero · Módulo 02 (O) — visitante

| Método | Ruta                             | Cuerpo → Respuesta                                                                                                                                                                                                                                                                                                                                              |
| ------ | -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/public/qr/:token`              | público → `{ building: { id, name, address, radiusMeters } }` o 403 `QR_INVALIDO`                                                                                                                                                                                                                                                                               |
| POST   | `/public/validate`               | público, `{ token, deviceId (uuid v4), latitude, longitude }` → `{ visitorToken, building: { …, distanceMeters } }` o 403 con `reason`: `QR_INVALIDO`, `DISPOSITIVO_BLOQUEADO`, `FUERA_DE_RADIO` (agrega `distanceMeters` y `radiusMeters`), `LIMITE_DE_LLAMADAS`. 503 si el edificio no tiene ubicación                                                        |
| GET    | `/public/units?q=`               | `visitorToken` → `[{ id, label, displayText, dnd, hasResidents }]` ordenadas por piso. La búsqueda solo mira lo visible (piso, número, nombre o alias elegido), sin tildes ni "°". Nunca teléfonos ni emails                                                                                                                                                    |
| POST   | `/public/messages`               | `visitorToken`, `{ unitId, visitId?, text }` → `Message` (`LEFT_MESSAGE`). **Implementado por JM** en `apps/api/src/calls/` porque dispara `message:left` y el push. Con `visitId`: la visita tiene que ser de ese dispositivo y unidad, ya terminada, y un solo mensaje por visita. Sin `visitId`: máximo 3 por unidad cada 10 min. Texto hasta 500 caracteres |
| GET    | `/public/guest-passes/:code`     | `visitorToken` → `{ guestName, unitLabel, validFrom, validTo, status, usable }` (pase del mismo edificio)                                                                                                                                                                                                                                                       |
| POST   | `/public/guest-passes/:code/use` | `visitorToken` → `{ guestName, unitLabel, usedAt }`. Marca el pase como usado y manda push `guest` a la unidad                                                                                                                                                                                                                                                  |

Orden de validación: QR → bloqueo → distancia → límite por hora. Web: `/q/[token]` (`components/portero/`).

### Mi unidad · Módulo 04 (O) — perfil `RESIDENT`

`?unitId=` es opcional en todas: solo hace falta si el residente vive en más de una unidad (por defecto, la primera).

| Método | Ruta                       | Cuerpo → Respuesta                                                                                                                                                        |
| ------ | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/me/unit`                 | → `{ id, label, displayMode, displayName, alias, displayText, dndEnabled, dndStart, dndEnd, dndActive, myRole, building }`                                                |
| PATCH  | `/me/unit`                 | `{ displayMode?, displayName?, alias?, dndEnabled?, dndStart?, dndEnd? }` (horas `HH:mm` de Argentina; las dos vacías = todo el día; si inicio > fin cruza la medianoche) |
| GET    | `/me/unit/members`         | → `{ unitId, canManage, members[], invitations[] }`                                                                                                                       |
| POST   | `/me/unit/members`         | solo titular, `{ email, name }` → invitación `CONVIVIENTE` con `InvitationsService`                                                                                       |
| DELETE | `/me/unit/members/:userId` | solo titular, solo convivientes (reusa `UnitsService.removeMember`)                                                                                                       |
| DELETE | `/me/unit/invitations/:id` | solo titular, anula una invitación pendiente de la unidad                                                                                                                 |

### Invitados · Módulo 05 (O) — perfil `RESIDENT` · entidad `GuestPass`

| Método | Ruta                                                       | Cuerpo → Respuesta                                                                                                                                                                    |
| ------ | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/me/guest-passes?page&limit&sortBy&order&q&status&unitId` | paginado. `sortBy`: `createdAt`, `validFrom` (defecto), `validTo`, `guestName`, `code`. `status`: `ACTIVE`, `UPCOMING`, `EXPIRED`, `USED`, `REVOKED`. `q` busca por invitado o código |
| GET    | `/me/guest-passes/export?format=xlsx\|pdf`                 | mismo filtro que el listado → archivo                                                                                                                                                 |
| GET    | `/me/guest-passes/:id`                                     | → pase con `unitLabel`, `status`, `createdBy`                                                                                                                                         |
| POST   | `/me/guest-passes`                                         | `{ guestName, validFrom, validTo, unitId? }` → pase con código de 6 caracteres (sin 0/O/1/I/L). Máx. 31 días, hasta 3 meses antes                                                     |
| PATCH  | `/me/guest-passes/:id`                                     | `{ guestName?, validFrom?, validTo? }` (no si está usado o anulado)                                                                                                                   |
| DELETE | `/me/guest-passes/:id`                                     | baja lógica: queda `REVOKED` (`revokedAt`)                                                                                                                                            |

Un pase se usa una sola vez dentro de su horario. Lo ven todos los residentes de la unidad.

### Historial · Módulo 06 (O)

| Método | Ruta                                                                          | Perfil                                                                                                                                                        |
| ------ | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/me/visits?page&limit&sortBy&order&status&type&from&to&q&unitId`             | `RESIDENT` · `sortBy`: `startedAt`, `status`, `type`, `distanceMeters`. Cada visita trae `messages`, `answeredBy` y `reported`. Sin `deviceId` ni coordenadas |
| GET    | `/me/messages?page&limit&unread&q&unitId`                                     | `RESIDENT` · mensajes dejados (`LEFT_MESSAGE`) + `unreadCount`                                                                                                |
| PATCH  | `/me/messages/:id/read`                                                       | `RESIDENT`                                                                                                                                                    |
| GET    | `/admin/visits?page&limit&sortBy&order&status&type&from&to&unitId&deviceId&q` | `BUILDING_ADMIN` · con `deviceId`, `distanceMeters`, `reports` y `deviceBlocked`                                                                              |
| GET    | `/admin/visits/export?format=xlsx\|pdf`                                       | `BUILDING_ADMIN` · mismos filtros → archivo                                                                                                                   |
| GET    | `/admin/visits/:id`                                                           | `BUILDING_ADMIN` · ficha con mensajes, aperturas, reportes, dispositivo, `deviceVisits` y `deviceBlock`                                                       |

`from` (incluido) y `to` (excluido) en ISO 8601.

### Seguridad · Módulo 08 (O)

| Método | Ruta                                                             | Perfil                                                                                                     |
| ------ | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| GET    | `/admin/devices/blocked`                                         | `BUILDING_ADMIN` → bloqueos vigentes con `visits`                                                          |
| POST   | `/admin/devices/:deviceId/block` `{ reason, expiresAt? }`        | `BUILDING_ADMIN` · el dispositivo tiene que haber llamado al edificio; si ya estaba bloqueado se actualiza |
| DELETE | `/admin/devices/:deviceId/block`                                 | `BUILDING_ADMIN` · levanta el bloqueo (`liftedAt`)                                                         |
| PATCH  | `/admin/building/limits` `{ callLimitPerHour }` (1–60)           | `BUILDING_ADMIN`                                                                                           |
| POST   | `/reports` `{ visitId, reason }`                                 | `RESIDENT` · visita de su unidad, uno abierto por visita                                                   |
| GET    | `/platform/reports?page&limit&sortBy&order&status&buildingId&q`  | `SYSTEM_ADMIN` · con `visit.unitLabel`, `deviceBlocked`, `deviceReports`                                   |
| PATCH  | `/platform/reports/:id` `{ status }`                             | `SYSTEM_ADMIN` · `REVIEWED`, `DISMISSED` u `OPEN` (reabrir)                                                |
| GET    | `/platform/devices/blocked?page&limit&sortBy&order&buildingId&q` | `SYSTEM_ADMIN` · bloqueos vigentes de todos los edificios                                                  |

`AccessPolicyService` (global, `apps/api/src/security/`) concentra las reglas: bloqueo vigente, `callLimitPerHour`
por dispositivo y edificio en la última hora, y "no molestar" de la unidad (`isDndActive` en `security/dnd.ts`).
Lo usan `POST /public/validate` y `call:start`.

### Llamadas · Módulo 03 (JM)

| Método | Ruta                                                     | Perfil                                                                                                                                                                                                                                     |
| ------ | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| GET    | `/push/vapid-public-key`                                 | público → `{ publicKey }` (503 si no hay claves VAPID)                                                                                                                                                                                     |
| POST   | `/push/subscribe` `{ endpoint, keys: { p256dh, auth } }` | `RESIDENT`                                                                                                                                                                                                                                 |
| DELETE | `/push/subscribe` `{ endpoint }`                         | `RESIDENT`                                                                                                                                                                                                                                 |
| GET    | `/calls/ice-servers`                                     | `RESIDENT` o `visitorToken` → `{ iceServers }` (credenciales TURN temporales)                                                                                                                                                              |
| GET    | `/doors`                                                 | `RESIDENT` → puertas activas `[{ id, name, isMain, openSeconds }]`, la principal primero. `[]` si el edificio no tiene cerradura                                                                                                           |
| POST   | `/door/open` `{ visitId?, doorId? }`                     | `RESIDENT` → publica en MQTT → `{ eventId, visitId, doorId, doorName, seconds, confirmed }`. Sin `doorId`, la principal. 400 sin cerradura o puerta desactivada, 429 doble toque (4 s por puerta), 503 sin broker. **Implementado por JM** |
| POST   | `/dev/visitor-token` `{ qrToken, deviceId }`             | público, **solo desarrollo** (404 con `NODE_ENV=production`) → `{ visitorToken, building, units }` sin validar ubicación. Para probar llamadas en `/dev/llamada` hasta que esté `/public/validate`                                         |

### Puertas · Módulo 03 (JM) — perfil `BUILDING_ADMIN` · entidad `Door`

| Método | Ruta                                            | Cuerpo → Respuesta                                                                                                                                                                                              |
| ------ | ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/admin/doors?page&limit&sortBy&order&q&active` | paginado. `sortBy`: `name` (defecto, `asc`), `createdAt`, `openSeconds`, `lastSeenAt`. `q` busca en nombre, ubicación y tópico. `active=true\|false`. Cada ítem trae `opens30d` y `lastOpenedAt`                |
| GET    | `/admin/doors/export?format=xlsx\|pdf\|csv`     | mismos filtros → archivo. El CSV va con `;` y BOM UTF-8 (lo abre bien Excel en español)                                                                                                                         |
| GET    | `/admin/doors/:id`                              | ficha: puerta + `stats { total, confirmed, last30Days, bySource }` + `recentOpens` (20, con quién abrió y la visita)                                                                                            |
| POST   | `/admin/doors`                                  | `{ name, location?, mqttTopic?, openSeconds? (1–60), isMain?, active? }` → ficha. Sin tópico se arma `portero/edificio/{id}/puerta/{nombre}`. 409 nombre repetido en el edificio o tópico usado por otra puerta |
| PATCH  | `/admin/doors/:id`                              | mismos campos, opcionales. `isMain: true` desmarca la anterior; la principal no se desmarca (se elige otra). Desactivar la principal pasa la marca a otra activa                                                |
| DELETE | `/admin/doors/:id`                              | baja física; sus aperturas quedan con `doorName`. No se puede borrar la última puerta del edificio                                                                                                              |
| POST   | `/admin/doors/:id/open`                         | "Probar apertura" (origen `ADMIN`), aunque esté desactivada → igual que `/door/open`                                                                                                                            |

Una sola puerta principal por edificio: es la que se abre desde una llamada. Un edificio sin puertas recibe una
"Entrada principal" con el tópico y los segundos de Cerradura la primera vez que se usa. `Building.lockType`
sigue siendo el interruptor general; `Building.mqttTopic` y `lockOpenSeconds` quedan solo como valores de esa
primera puerta. Web: `/admin/puertas` y `/admin/puertas/[id]`.

## 7. Socket.IO (JM)

- Namespace: `/calls`. Path por defecto (`/socket.io`). En prod pasa por Caddy en el mismo dominio.
- Conexión: `io('/calls', { auth: { token } })` con el JWT del residente o el `visitorToken`.
  Solo entran residentes y visitantes. Al conectar el server emite `ready`; si el token no sirve, `auth:error { message }` y corta.
  Si un residente se conecta mientras una llamada de su unidad está sonando (por ejemplo, abrió la app desde la
  notificación), recibe ese `call:incoming` al instante.
- Todos los eventos cliente → server devuelven ack: `{ ok: true }` (o `{ visitId }` en `call:start`) o `{ error }` con el mensaje en español.
- Web: `useResidentCalls()` / `useVisitorCall(visitorToken)` en `apps/web/src/lib/calls/`. El residente ya recibe llamadas
  y mensajes dejados en todo `/residente/*` (`ResidentCalls` y `PushPrompt` montados en `app/residente/layout.tsx`).
  Para el portero (Owen): `useVisitorCall` tiene `call(unitId, type, text?)`, `hangUp`, `toggleMute`, `toggleCamera`,
  `leaveMessage(text)` y `state.messages` (respuestas rápidas); `LocalPreview` y `RemoteMedia` en `components/calls/CallParts.tsx`.
  `getDeviceId()` en `apps/web/src/lib/device.ts`.
- Salas: `unit:{unitId}` (residentes de la unidad), `visit:{visitId}` (visitante + quien atiende), `building:{buildingId}`.

| Evento                           | Dirección                                              | Payload                                                                                                                                                                                               |
| -------------------------------- | ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `call:start`                     | visitante → server                                     | `{ unitId, type: 'VOICE'\|'VIDEO'\|'RING', text? }` → ack `{ visitId }` o `{ error }`                                                                                                                 |
| `call:incoming`                  | server → `unit:{id}`                                   | `{ visitId, unitLabel, type, text?, startedAt }`                                                                                                                                                      |
| `call:accept`                    | residente → server                                     | `{ visitId }`                                                                                                                                                                                         |
| `call:accepted`                  | server → `visit:{id}` + `unit:{id}`                    | `{ visitId, answeredBy: { name } }` (a la unidad para que dejen de sonar los otros teléfonos)                                                                                                         |
| `call:reject`                    | residente → server                                     | `{ visitId }`                                                                                                                                                                                         |
| `call:cancel`                    | visitante → server                                     | `{ visitId }`                                                                                                                                                                                         |
| `call:end`                       | cualquiera → server                                    | `{ visitId }`                                                                                                                                                                                         |
| `call:ended`                     | server → `visit:{id}` + `unit:{id}`                    | `{ visitId, status }`                                                                                                                                                                                 |
| `webrtc:offer` / `webrtc:answer` | ambos                                                  | `{ visitId, sdp }`                                                                                                                                                                                    |
| `webrtc:ice`                     | ambos                                                  | `{ visitId, candidate }`                                                                                                                                                                              |
| `message:quick`                  | residente → server → visitante                         | `{ visitId, text }` (se guarda como `QUICK_REPLY`; al visitante llega con `createdAt`)                                                                                                                |
| `message:left`                   | server → `unit:{id}`                                   | `Message` + `unitLabel`                                                                                                                                                                               |
| `door:open`                      | residente → server                                     | `{ visitId, doorId? }` → ack `{ eventId, doorId, doorName, seconds }`. Solo quien atendió, durante la llamada o hasta 2 min después de cortar. Sin `doorId`, la principal                             |
| `door:opened`                    | server → residente que abrió + visitante de esa visita | `{ visitId \| null, eventId, doorId, doorName, seconds, confirmed }`: primero `confirmed: false` (salió la orden) y `true` cuando la cerradura responde. Le llega al visitante aunque ya haya cortado |

Si nadie atiende en **30 s**, el server marca la visita `MISSED` y emite `call:ended`.

`call:start` también aplica `AccessPolicyService.checkCall()` (Módulo 08): con el dispositivo bloqueado, el límite por
hora superado o la unidad en "no molestar", el ack es `{ error }` con el motivo. La visita guarda `latitude`,
`longitude` y `distanceMeters` del visitorToken.

WebRTC: el visitante manda la oferta cuando recibe `call:accepted`; el residente arma su conexión antes de `call:accept`.
`webrtc:*` solo se reenvía entre el visitante y quien atendió, y solo con la llamada atendida.
Si cualquiera de los dos se desconecta, la llamada termina. Cortar una llamada atendida la deja `ANSWERED` con `endedAt`;
rechazar → `REJECTED`; el visitante cancela antes de que atiendan → `CANCELLED`.
Las llamadas en curso viven en memoria: la API corre en **una sola instancia**.

Tipos: `VOICE` (audio en los dos sentidos), `VIDEO` (el visitante manda cámara + audio, el residente **solo audio**:
no se le muestra la cara de quien vive ahí a quien está en la puerta), `RING` (timbre sin audio: atender = "lo vi"
y responder con mensajes rápidos). `text` acompaña a cualquier tipo y se guarda como `RING_TEXT`.

### Web Push (JM)

- `PushService.sendToUnit(unitId, payload)` (global, `apps/api/src/push/`) avisa a todos los dispositivos de los residentes
  activos de la unidad. Las suscripciones que el navegador da de baja (404/410) se borran solas.
- El service worker es `apps/web/public/sw.js` (scope `/`). **Es uno solo por sitio**: si alguien agrega caché offline
  para la PWA, va en ese mismo archivo.
- Payloads: `{ kind: 'call', visitId, unitLabel, type, text?, url }` · `{ kind: 'call-ended', visitId, status }`
  (reemplaza o cierra el aviso) · `{ kind: 'message', messageId, unitLabel, text, url }` ·
  `{ kind: 'guest', passId, guestName, unitLabel, url }` (un invitado usó su pase, Módulo 05).
- Web: `enablePush()` / `disablePush()` / `getPushStatus()` en `apps/web/src/lib/calls/push.ts`. El aviso para activarlas
  (`PushPrompt`) ya está en el layout de `/residente`.

### TURN (JM)

coturn con `use-auth-secret`: la API da credenciales que vencen en 1 hora. En desarrollo corre en `docker compose`
(`turn:127.0.0.1:3478`); en el VPS con `network_mode: host` (ver DEPLOY.md). Para probar que el relay anda:
`localStorage.setItem('portero.forceRelay', '1')` en los dos navegadores.

## 8. MQTT (apertura remota, JM)

- Broker: Mosquitto (`MQTT_URL`, por defecto `mqtt://localhost:1883`).
- Tópico de orden: `Door.mqttTopic` (uno por puerta, único). La migración `doors` convirtió la cerradura de cada
  edificio en su "Entrada principal" con el mismo tópico (`Building.mqttTopic` o `portero/edificio/{buildingId}/cerradura`),
  así un ESP32 ya instalado sigue andando. Reglas del tópico en `apps/api/src/door/door-topic.ts` (sin `+`, `#`, `$`
  ni `/estado` al final).
  Payload: `{ "cmd": "open", "seconds": Door.openSeconds, "visitId": "..." | null, "ts": 1732800000000 }`
- Tópico de estado: `{tópico}/estado` → `{ "state": "open" | "closed", "ts": ... }`. Cada mensaje actualiza
  `Door.lastState` y `Door.lastSeenAt` (se ven en la tabla y la ficha).
- Solo se permite abrir si `Building.lockType !== 'NONE'`. Cada apertura crea un `DoorOpenEvent`
  (`RESIDENT_CALL` con visita, `RESIDENT_APP` desde el botón de inicio) y marca `Visit.doorOpened`.
  La orden se publica con QoS 1 y sin `retain` (una orden vieja nunca abre la puerta al reconectar la cerradura).
- Confirmación: el primer `{ state: 'open' }` en `{tópico}/estado` dentro de los 15 s confirma la última orden
  pendiente de esa puerta (`DoorOpenEvent.confirmed = true`) y se avisa con `door:opened`.
- Código: `apps/api/src/door/` (`DoorService.open(userId, { visitId?, doorId? })`, `DoorsService` para el CRUD,
  `MqttService`). Web: botón en la pantalla de llamada (`ResidentCalls`, abre la principal) y `DoorButton` en el
  inicio del residente (un botón por puerta activa; solo aparece si el edificio tiene cerradura).
  El visitante recibe `state.doorOpened` en `useVisitorCall` (Owen: mostrar "Te abrieron la puerta").
- **Simulador de cerradura**: `/simulador/cerradura?topic=...` (link en la ficha de cada puerta). Se conecta a
  Mosquitto por WebSocket (`ws://<host>:9001` o `NEXT_PUBLIC_MQTT_WS_URL`), muestra "Puerta abierta" con cuenta
  regresiva y responde `open` / `closed` por `{tópico}/estado`, igual que haría el ESP32.
  En producción Mosquitto no se expone, así que el simulador es para desarrollo y demos locales.

## 9. Correo

`MailService.send({ to, subject, html })` en `apps/api/src/mail/`. En desarrollo va a **Mailpit**
(`http://localhost:8025` para ver los correos). Plantillas en `apps/api/src/mail/templates.ts`.

## 10. Variables de entorno (`apps/api/.env`, ver `sample.env`)

| Variable                                                            | Ejemplo                                                                                               |
| ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                                                      | `postgresql://portero:portero@localhost:5432/portero`                                                 |
| `JWT_SECRET` / `JWT_EXPIRES_IN`                                     | cadena larga / `7d`                                                                                   |
| `QR_SECRET`                                                         | cadena larga, distinta del JWT                                                                        |
| `PUBLIC_WEB_URL`                                                    | `http://localhost:3000`                                                                               |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` / `MAIL_FROM` | `localhost` / `1025` / / / `Portero QR <no-responder@portero.local>`                                  |
| `MQTT_URL`                                                          | `mqtt://localhost:1883`                                                                               |
| `MQTT_USERNAME` / `MQTT_PASSWORD`                                   | opcionales (Mosquitto con `password_file`)                                                            |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT`          | (JM)                                                                                                  |
| `TURN_URL` / `TURN_SECRET`                                          | `turn:dominio:3478` (separar con comas) / secreto de coturn (`use-auth-secret`). Vacíos = solo STUN   |
| `STUN_URL`                                                          | opcional, por defecto `stun:stun.l.google.com:19302`                                                  |
| `CORS_ORIGIN`                                                       | `http://localhost:3000`                                                                               |
| `RECAPTCHA_SITE_KEY` / `RECAPTCHA_SECRET`                           | claves de reCAPTCHA v2 (en `sample.env` van las de prueba de Google). Secreto vacío = captcha apagado |

Web (`apps/web/.env.local`, ver `apps/web/sample.env`): `NEXT_PUBLIC_API_URL` (vacío = mismo dominio, usa el rewrite `/api`),
`API_INTERNAL_URL` (adónde reenvía el rewrite) y `NEXT_PUBLIC_MQTT_WS_URL` (simulador de cerradura).

## 11. Usuarios de prueba (`pnpm --filter api db:seed`)

Ver `apps/api/prisma/seed.ts`. Crea un administrador del sistema, un edificio de ejemplo en Bahía Blanca
con su administración, unidades de PB a 3° (A y B), dos residentes y visitas de ejemplo de los últimos
14 días. También pases de invitado con códigos fijos, mensajes dejados, "no molestar" en el 2° B, un
dispositivo bloqueado y un reporte de abuso. Las contraseñas y los códigos de prueba están en ese archivo.

## 12. Web: piezas compartidas

- `api(path, { method, body })` en `apps/web/src/lib/api.ts`: agrega el token y tira `ApiError` con el mensaje de Nest.
- `useSession()` / `useRequireRole('RESIDENT')` en `apps/web/src/lib/session.tsx`.
- `useApi<T>(path)` en `apps/web/src/lib/useApi.ts`: GET con `data`, `error`, `reload`.
- `Shell`, `PageHead`, `Modal` en `apps/web/src/components/Shell.tsx`; estilos en `globals.css`
  (`.card`, `.btn primary`, `.stack`, `.row`, `.badge ok|warn|danger`, tablas).
- Listados: `useListQuery()` (`lib/useListQuery.ts`) arma `?page&limit&sortBy&order&q` + filtros; `SortTh`, `Pager`,
  `ExportButtons` y `Tabs` en `components/ListControls.tsx`. `download(path, nombre)` en `lib/api.ts` baja archivos con el token.
- Rutas: `/ingresar`, `/recuperar`, `/restablecer`, `/invitacion/[token]`, `/admin/*`, `/plataforma/*`,
  `/residente` (inicio, `/unidad`, `/invitados`, `/invitados/[id]`, `/historial`) y `/q/[token]` (portero del visitante).
- PWA: `app/manifest.ts` + íconos en `public/icons/`. El service worker sigue siendo solo `public/sw.js`.

## 13. Calidad

- `pnpm lint` (ESLint en `apps/api` y `apps/web`), `pnpm typecheck` y `pnpm test` (jest en la API, archivos `*.spec.ts`).
- Correr los tres antes de abrir un PR a `dev`.
