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
- `SMTP_*`: un servicio de correo real (Brevo y Mailgun tienen plan gratis; Gmail funciona con
  una *contraseña de aplicación*).
- `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY`: generarlas una vez con `npx web-push generate-vapid-keys`.
  Si se cambian, cada residente tiene que volver a activar las notificaciones.
- `TURN_SECRET`: `openssl rand -hex 32`. `TURN_URL` no hace falta: lo arma `docker-compose.prod.yml` con `DOMAIN`.

> **Importante:** si se cambia `QR_SECRET` después de imprimir los carteles, todos los QR dejan de valer.

## 4. Levantar

```sh
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build
docker compose -f docker-compose.prod.yml --env-file .env.prod logs -f api caddy
```

La API aplica las migraciones sola al arrancar. Caddy tarda unos segundos en obtener el certificado.

Crear el primer administrador del sistema:

```sh
docker compose -f docker-compose.prod.yml --env-file .env.prod exec api \
  node dist/cli/create-admin.js tu-correo@dominio.com "Tu nombre"
```

Muestra una contraseña generada una sola vez. Con ella se entra en `https://DOMINIO/ingresar`.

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
