# Colección de Postman

`portero-qr.postman_collection.json` tiene una carpeta por módulo:

| Carpeta | Peticiones | Ingresar con |
| --- | --- | --- |
| 01 · Acceso | login, mis datos, cambiar y recuperar contraseña, invitaciones | cualquiera |
| 02 · Portero (visitante) | edificio del QR, validar QR y ubicación (también desde lejos), unidades, ver y usar un pase de invitado | empieza con su **Login** y el token del cartel |
| 03 · Llamadas y puertas | **Puertas** (CRUD de la tabla `Door`: alta, búsqueda, paginado, filtro, ficha, edición, prueba de apertura, exportar XLSX/PDF/CSV, baja), apertura remota, notificaciones, servidores ICE y visitante de prueba | cada subcarpeta empieza con su propio **Ingresar** |
| 04 · Mi unidad | cómo aparezco en el portero, no molestar, convivientes e invitaciones | empieza con su **Login** |
| 05 · Pases de invitado (CRUD) | listado paginado, alta, ficha, modificación, baja y exportar XLSX/PDF/CSV | empieza con su **Login** |
| 06 · Historial | visitas, perdidas y mensajes del residente; registro de visitas, ficha y exportación de la administración | empieza con sus **Login** |
| 07 · Edificio | edificio, gráfico, ubicación, cerradura, cartel QR, unidades (paginado y ficha), residentes, comunicados | `administracion@portero.local` |
| 08 · Seguridad | límite de llamadas, bloquear y desbloquear dispositivos, reportes de abuso | empieza con sus **Login** |
| 09 · Plataforma | métricas, edificios, usuarios, invitaciones de administración | `admin@portero.local` |

Las carpetas 02, 04, 05, 06 y 08 guardan sus propios tokens (`token_residente`, `token_admin`, `token_sistema`),
así que se pueden correr solas con el runner, sin tocar `email`.

## Cómo usarla

1. Levantar el proyecto y correr el seed (ver el README principal).
2. En Postman: **Import** → elegir el archivo `.json`.
3. En la colección, pestaña **Variables**, revisar `email` (por defecto, la administración del edificio).
4. Ejecutar **01 · Acceso → Ingresar**. El token queda guardado en `token` y lo usan todas las demás.
5. Para cambiar de perfil, cambiar `email` y volver a ejecutar **Ingresar**.

Algunas peticiones guardan ids solas (`unitId`, `buildingId`, `invitationId`, `announcementId`), así se pueden
ejecutar en orden. Los tokens de los correos (`inviteToken`, `resetToken`) se copian a mano desde Mailpit
(<http://localhost:8025>).

## Captcha

Ingresar, recuperar contraseña y aceptar invitación piden `captchaToken`. En desarrollo la API usa las claves de
prueba de Google, que aceptan cualquier texto, así que la variable `captcha` ya trae `"postman"`. Contra el
servidor de producción esas peticiones no funcionan desde Postman: hay que hacerlas desde la web.

## Agregar una carpeta

Cada integrante agrega su carpeta en el mismo archivo (Postman → **Export** → Collection v2.1) y la sube en su rama.
Si la API responde con el formato `{ msg, code, data }`, los scripts que guardan variables ya leen `data`.
