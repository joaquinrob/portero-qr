# Prototipo - Plantilla de entrega

Portero virtual con QR · UTN Facultad Regional Bahía Blanca

## **1 Grupo e integrantes**

**Número de grupo** : 26

| **Nombre y apellido**    | **Legajo** |
| ------------------------ | ---------- |
| Joaquín Robles           | [22854]    |
| Owen Bamberger           | [22309]    |
| Juan Manuel García Amado | [22364]    |

## **2 Repositorios**

Repositorio backend: https://github.com/joaquinrob/portero-qr (monorepo: `apps/api`)

Repositorio frontend: https://github.com/joaquinrob/portero-qr (mismo repositorio: `apps/web`)

## **3 URL públicas del despliegue**

Backend (API): [pegar URL pública] (la API se sirve en `https://<dominio>/api`, healthcheck en `/api/health`)

Frontend (sistema): [pegar URL pública]

## **4 Usuarios del sistema**

Cuentas de acceso por cada perfil de usuario. Las crea el seed de datos de prueba (`pnpm --filter api db:seed`).

| **Perfil**                             | **Usuario**                  | **Contraseña** |
| -------------------------------------- | ---------------------------- | -------------- |
| Administrador del sistema              | admin@portero.local          | Portero2026!   |
| Administración del edificio (Operador) | administracion@portero.local | Portero2026!   |
| Residente (titular 1° A)               | residente1@portero.local     | Portero2026!   |
| Residente (titular 2° B)               | residente2@portero.local     | Portero2026!   |

El visitante no tiene cuenta: ingresa escaneando el QR del edificio (pantalla **Cartel QR** del administrador, enlace `/q/...`).

## **5 Variables de entorno**

### **Backend**

Archivo `apps/api/.env` (copiar desde `apps/api/sample.env`). Los servicios (Postgres, Mailpit, Mosquitto) se levantan con `docker compose up -d`.

| **Clave**          | **Valor**                                                                                                   |
| ------------------ | ----------------------------------------------------------------------------------------------------------- |
| DATABASE_URL       | postgresql://portero:portero@localhost:5432/portero                                                         |
| PORT               | 4000                                                                                                        |
| CORS_ORIGIN        | http://localhost:3000                                                                                       |
| PUBLIC_WEB_URL     | http://localhost:3000                                                                                       |
| JWT_SECRET         | cadena larga y aleatoria (`node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`) |
| JWT_EXPIRES_IN     | 7d                                                                                                          |
| QR_SECRET          | otra cadena larga y aleatoria, distinta de JWT_SECRET                                                       |
| SMTP_HOST          | localhost                                                                                                   |
| SMTP_PORT          | 1025                                                                                                        |
| SMTP_USER          | (vacío)                                                                                                     |
| SMTP_PASS          | (vacío)                                                                                                     |
| SMTP_SECURE        | false                                                                                                       |
| MAIL_FROM          | "Portero QR <no-responder@portero.local>"                                                                   |
| RECAPTCHA_SITE_KEY | 6LeIxAcTAAAAAJcZVRqyHh71UMIEGNQ_MXjiZKhI (clave de prueba de Google)                                        |
| RECAPTCHA_SECRET   | 6LeIxAcTAAAAAGG-vFI1TnRWxMZNFuojJ4WifJWe (clave de prueba de Google)                                        |
| MQTT_URL           | mqtt://localhost:1883                                                                                       |
| MQTT_USERNAME      | (vacío)                                                                                                     |
| MQTT_PASSWORD      | (vacío)                                                                                                     |
| VAPID_PUBLIC_KEY   | generar con `npx web-push generate-vapid-keys`                                                              |
| VAPID_PRIVATE_KEY  | generar con `npx web-push generate-vapid-keys`                                                              |
| VAPID_SUBJECT      | mailto:admin@portero.local                                                                                  |
| TURN_URL           | (vacío; opcional `turn:127.0.0.1:3478` con el coturn de docker compose)                                     |
| TURN_SECRET        | portero-dev-turn-secret                                                                                     |
| STUN_URL           | (vacío)                                                                                                     |

### **Frontend**

Archivo `apps/web/.env.local` (opcional, copiar desde `apps/web/sample.env`). En desarrollo funciona sin este archivo: la web reenvía `/api` y `/socket.io` a la API en `localhost:4000`.

| **Clave**               | **Valor**                                  |
| ----------------------- | ------------------------------------------ |
| API_INTERNAL_URL        | http://localhost:4000                      |
| NEXT_PUBLIC_API_URL     | (vacío = mismo dominio que la web)         |
| NEXT_PUBLIC_MQTT_WS_URL | (vacío = ws://&lt;host de la web&gt;:9001) |

## **6 Tablero de trabajo**

URL del tablero de Jira o Trello: https://trello.com/b/dynq3qYs/portero-qr-grupo-26

## **7 Colección de Postman**

Adjunten la colección exportada en formato JSON junto con este documento.

Nombre del archivo: portero-qr.postman_collection.json (en el repositorio: `docs/postman/portero-qr.postman_collection.json`)

## **8 Diagrama entidad relación**

URL del diagrama: https://github.com/joaquinrob/portero-qr/blob/dev/docs/diagrama-er.png (también en PDF: https://github.com/joaquinrob/portero-qr/blob/dev/docs/diagrama-er.pdf)

## **9 Rama (Git)**

Branch: dev

## **Anexo 1 Diagrama entidad relación**

![Diagrama entidad relación](portero-qr/docs/diagrama-er.png)
