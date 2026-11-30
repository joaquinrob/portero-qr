# Deploy en el VPS

Sin HTTPS no funcionan la cámara, la ubicación ni las notificaciones del celular, por eso el deploy
usa **Caddy**, que saca y renueva el certificado de Let's Encrypt automáticamente.

## 1. Requisitos

- VPS con Ubuntu 22.04/24.04, 1 GB de RAM o más (2 GB recomendado para compilar las imágenes).
- Un dominio o subdominio con un registro **A** apuntando a la IP del VPS (ej. `portero.midominio.com`).
  Sin dominio propio sirve uno gratuito tipo DuckDNS.
- Puertos **80** y **443** abiertos en el firewall del proveedor, y para las llamadas (TURN):
  **3478** UDP y TCP y el rango **49160–49999** UDP.

## 2. Preparar el servidor (una sola vez)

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

## 3. Configurar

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

## 4. Levantar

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

## 5. Actualizar a una versión nueva

```sh
git pull
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build
```

## 6. Respaldos

- El servicio `backup` hace un `pg_dump` comprimido **todos los días a las 4:00** en `./backups`
  y conserva 7 diarios, 4 semanales y 6 mensuales.
- Respaldo inmediato: `sh infra/scripts/backup-now.sh`
- Restaurar (borra los datos actuales): `sh infra/scripts/restore.sh backups/daily/<archivo>.sql.gz`
- Conviene copiar `./backups` fuera del VPS de vez en cuando (ej. `rsync` o `scp` a otra máquina).

## 7. Problemas comunes

| Síntoma | Causa probable |
| --- | --- |
| Caddy no obtiene el certificado | El registro A todavía no propagó, o el puerto 80 está cerrado |
| No llegan los correos | Revisar `SMTP_*` y `docker compose ... logs api` |
| Error 401 en todo después de reiniciar | Se cambió `JWT_SECRET`: hay que volver a ingresar |
| El QR dice "no válido" | Se cambió `QR_SECRET` o se regeneró el cartel: imprimir el nuevo |
