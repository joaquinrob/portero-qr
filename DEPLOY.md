# Deploy

Hay dos formas de poner el sistema en internet. Las dos usan HTTPS, sin el que no funcionan la cámara,
la ubicación ni las notificaciones del celular.

| | A. Render + Neon (la que usamos) | B. VPS propio |
| --- | --- | --- |
| Costo | Gratis, sin tarjeta | El VPS |
| Deploy | Automático en cada push a `main` | `git pull` + `docker compose` |
| Base de datos | Neon (PostgreSQL administrado) | PostgreSQL en el mismo VPS |
| Respaldo diario | GitHub Actions (`.github/workflows/backup-db.yml`) | Contenedor `backup` |
| Llamadas con datos móviles | Solo STUN: pueden no conectar fuera del wifi | TURN propio (coturn) |
| Se duerme | Sí, a los 15 min sin uso (la primera visita tarda ~1 min) | No |

## A. Render + Neon

Queda así:

- Web: <https://portero-qr-g26-web.onrender.com>
- API: <https://portero-qr-g26-api.onrender.com/api/health>

Todo sale de [`render.yaml`](render.yaml). Las cuentas se crean una sola vez y cualquiera del grupo puede
hacerlo. Las claves y contraseñas se cargan directo en cada panel: no van al repo ni por chat.

### A1. Base de datos en Neon

1. Entrar a <https://neon.tech> y crear la cuenta (se puede con GitHub).
2. **Create project**: nombre `portero-qr`, Postgres 17, región **AWS US East 1 (N. Virginia)**, la misma que Render.
3. En **Connect**, apagar **Connection pooling** y copiar la cadena de conexión
   (`postgresql://...neon.tech/neondb?sslmode=require`). Es secreta: se pega solo en Render y en GitHub.

### A2. Claves de reCAPTCHA

En <https://www.google.com/recaptcha/admin> crear un sitio **reCAPTCHA v2 → casilla "No soy un robot"** con el
dominio `portero-qr-g26-web.onrender.com` (sin `https://`). Copiar la clave del sitio y la clave secreta.

### A3. Servicios en Render

1. Entrar a <https://render.com> con GitHub y darle acceso al repositorio `joaquinrob/portero-qr`.
2. **New → Blueprint**, elegir el repositorio y la rama `main`. Render lee `render.yaml` y muestra los dos servicios.
3. Completar las variables que pide:

   | Variable | Valor |
   | --- | --- |
   | `DATABASE_URL` | la cadena de Neon (A1) |
   | `RECAPTCHA_SITE_KEY` / `RECAPTCHA_SECRET` | las claves de A2 |
   | `INITIAL_ADMIN_EMAIL` | correo del administrador del sistema |
   | `INITIAL_ADMIN_PASSWORD` | su contraseña (vacía = se genera y aparece una vez en **Logs** de la API) |
   | `DEMO_PASSWORD` | contraseña de los usuarios de la demo (vacía = se genera y aparece en **Logs**) |

   El resto se puede dejar vacío y completar después (correo, MQTT, notificaciones).
4. **Apply**. El primer deploy tarda unos 10 minutos por servicio.
5. Probar <https://portero-qr-g26-api.onrender.com/api/health> y después entrar a la web.

Al arrancar, la API aplica las migraciones y crea los datos iniciales (ver [B4](#4-levantar)): el administrador
del sistema y el **Edificio de demostración** con `administracion@demo.portero.local`,
`residente1@demo.portero.local` y `residente2@demo.portero.local`.

> Si Render les puso un sufijo a los nombres (porque `portero-qr-g26-…` estaba tomado), cambiar `PUBLIC_WEB_URL`,
> `CORS_ORIGIN` (API) y `NEXT_PUBLIC_API_URL`, `API_INTERNAL_URL` (web) por las URLs reales, y en la web hacer
> **Manual Deploy → Clear build cache & deploy**: esas variables se fijan al compilar.

### A4. Respaldo diario

En GitHub: **Settings → Secrets and variables → Actions → New repository secret**, nombre `NEON_DATABASE_URL`, con
la misma cadena de Neon. Desde ahí, todos los días a las 04:00 (hora argentina) el workflow
**Respaldo diario de la base** guarda un `pg_dump` como artefacto por 30 días. Para probarlo: **Actions → Respaldo
diario de la base → Run workflow**.

Restaurar un respaldo:

```sh
pg_restore --clean --no-owner -d "<cadena de Neon>" portero-AAAA-MM-DD.dump
```

### A5. Correo

Con Resend (ver [Correo con Resend](#correo-con-resend)) se cargan en la API `SMTP_PASS` (la API key) y `MAIL_FROM`.
Sin dominio verificado, Resend solo deja mandar desde `onboarding@resend.dev` y únicamente al correo de la cuenta:
alcanza para mostrar una invitación en la demo. Para mandar a cualquiera hace falta verificar un dominio.

### A6. Opcionales

- **Apertura remota y simulador de cerradura:** para la demo sirve el broker público de EMQX (sin usuario, así que
  cualquiera que sepa el tópico podría publicar: solo para probar). En la API, `MQTT_URL=mqtts://broker.emqx.io:8883`.
  En la web, `NEXT_PUBLIC_MQTT_WS_URL=wss://broker.emqx.io:8084/mqtt` y volver a desplegarla.
- **Notificaciones push:** `npx web-push generate-vapid-keys` y cargar `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` en la API.

### A7. Actualizar

Cada merge o push a `main` despliega los dos servicios solos. Antes de una demo, abrir la web y `/api/health`
un minuto antes para despertarlos.

## B. VPS propio (Docker Compose + Caddy)

**Caddy** saca y renueva el certificado de Let's Encrypt automáticamente.

### 1. Requisitos

- VPS con Ubuntu 22.04/24.04, 1 GB de RAM o más (2 GB recomendado para compilar las imágenes).
- Un dominio o subdominio con un registro **A** apuntando a la IP del VPS (ej. `portero.midominio.com`).
  Sin dominio propio sirve uno gratuito tipo DuckDNS.
- Puertos **80** y **443** abiertos en el firewall del proveedor, y para las llamadas (TURN):
  **3478** UDP y TCP y el rango **49160–49999** UDP.

### 2. Preparar el servidor (una sola vez)

```sh
# Docker
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER   # cerrar sesión y volver a entrar

# Firewall
sudo ufw allow OpenSSH
sudo ufw allow 80,443/tcp
sudo ufw allow 443/udp
# TURN (coturn) para que las llamadas funcionen desde datos móviles
sudo ufw allow 3478
sudo ufw allow 49160:49999/udp
sudo ufw enable

# Código
git clone https://github.com/<usuario>/portero-qr.git
cd portero-qr
git checkout main
```

### 3. Configurar

```sh
cp .env.prod.example .env.prod
nano .env.prod
```

- `DOMAIN`: el dominio del paso 1, sin `https://`.
- `JWT_SECRET` y `QR_SECRET`: uno distinto cada uno, generado con `openssl rand -base64 48`.
- `POSTGRES_PASSWORD`: solo letras y números.
- `SMTP_*`: el correo real con Resend. Ver [Correo con Resend](#correo-con-resend) más abajo.
- `RECAPTCHA_SITE_KEY` / `RECAPTCHA_SECRET`: crear un sitio **reCAPTCHA v2, casilla "No soy un robot"** en
  <https://www.google.com/recaptcha/admin> y agregar el dominio de `DOMAIN`. Sin estas claves el captcha queda apagado.
- `INITIAL_ADMIN_EMAIL` (y opcionalmente `INITIAL_ADMIN_PASSWORD`): el administrador del sistema que se crea solo
  la primera vez. Con `SEED_DEMO=true` se crea además un edificio de demostración (ver paso 4).
- `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY`: generarlas una vez con `npx web-push generate-vapid-keys`.
  Si se cambian, cada residente tiene que volver a activar las notificaciones.
- `TURN_SECRET`: `openssl rand -hex 32`. `TURN_URL` no hace falta: lo arma `docker-compose.prod.yml` con `DOMAIN`.

> **Importante:** si se cambia `QR_SECRET` después de imprimir los carteles, todos los QR dejan de valer.

### Correo con Resend

1. Crear una cuenta en <https://resend.com> (el plan gratis alcanza: 3.000 correos por mes).
2. En **Domains**, agregar el dominio (o un subdominio, por ejemplo `mail.portero.ejemplo.com`) y cargar en el
   DNS los registros que muestra Resend. Esperar a que figure como *Verified*.
3. En **API Keys**, crear una clave con permiso *Sending access*.
4. En `.env.prod`:

   ```sh
   SMTP_HOST=smtp.resend.com
   SMTP_PORT=465
   SMTP_SECURE=true
   SMTP_USER=resend
   SMTP_PASS=re_xxxxxxxxx        # la API key del paso 3
   MAIL_FROM="Portero QR <no-responder@mail.portero.ejemplo.com>"   # del dominio verificado
   ```

La API ya manda por SMTP, así que no hay que cambiar código. Para probar: pedir una recuperación de contraseña
desde `https://DOMINIO/recuperar` y mirar **Emails** en el panel de Resend. Si algo falla, el motivo queda en
`docker compose ... logs api` (la API nunca corta un pedido por un correo que no salió).

### 4. Levantar

```sh
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build
docker compose -f docker-compose.prod.yml --env-file .env.prod logs -f api caddy
```

Al arrancar, la API aplica las migraciones y después carga los **datos iniciales**. Caddy tarda unos segundos en
obtener el certificado.

Datos iniciales (`apps/api/src/cli/seed-initial.ts`), que nunca borran ni pisan nada existente:

- **Administrador del sistema** con `INITIAL_ADMIN_EMAIL`. Si no se puso `INITIAL_ADMIN_PASSWORD`, la contraseña
  generada aparece una sola vez en el log:
  `docker compose -f docker-compose.prod.yml --env-file .env.prod logs api | grep seed`
- Con `SEED_DEMO=true`, el **Edificio de demostración**: 15 unidades (PB a 4°, A a C), un comunicado de bienvenida y
  estos usuarios, todos con `DEMO_PASSWORD`:

  | Correo | Perfil |
  |---|---|
  | `administracion@demo.portero.local` | Administración del edificio |
  | `residente1@demo.portero.local` | Residente, titular del 1° A |
  | `residente2@demo.portero.local` | Residente, titular del 2° B |

Con eso se entra en `https://DOMINIO/ingresar`. Para crear o resetear otro administrador del sistema a mano:

```sh
docker compose -f docker-compose.prod.yml --env-file .env.prod exec api \
  node dist/cli/create-admin.js tu-correo@dominio.com "Tu nombre"
```

### 5. Actualizar a una versión nueva

```sh
git pull
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build
```

### 6. Respaldos

- El servicio `backup` hace un `pg_dump` comprimido **todos los días a las 4:00** en `./backups`
  y conserva 7 diarios, 4 semanales y 6 mensuales.
- Respaldo inmediato: `sh infra/scripts/backup-now.sh`
- Restaurar (borra los datos actuales): `sh infra/scripts/restore.sh backups/daily/<archivo>.sql.gz`
- Conviene copiar `./backups` fuera del VPS de vez en cuando (ej. `rsync` o `scp` a otra máquina).

### 7. Problemas comunes

| Síntoma | Causa probable |
| --- | --- |
| Caddy no obtiene el certificado | El registro A todavía no propagó, o el puerto 80 está cerrado |
| No llegan los correos | Revisar `SMTP_*` y `docker compose ... logs api` |
| Error 401 en todo después de reiniciar | Se cambió `JWT_SECRET`: hay que volver a ingresar |
| El QR dice "no válido" | Se cambió `QR_SECRET` o se regeneró el cartel: imprimir el nuevo |
