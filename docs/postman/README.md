# Colección de Postman

`portero-qr.postman_collection.json` tiene una carpeta por módulo. Hoy están las de Joaquín y Juan Manuel:

| Carpeta | Peticiones | Ingresar con |
| --- | --- | --- |
| 01 · Acceso | login, mis datos, cambiar y recuperar contraseña, invitaciones | cualquiera |
| 03 · Llamadas y puertas | **Puertas** (CRUD de la tabla `Door`: alta, búsqueda, paginado, filtro, ficha, edición, prueba de apertura, exportar XLSX/PDF/CSV, baja), apertura remota, notificaciones, servidores ICE y visitante de prueba | cada subcarpeta empieza con su propio **Ingresar** |
| 07 · Edificio | edificio, gráfico, ubicación, cerradura, cartel QR, unidades (paginado y ficha), residentes, comunicados | `administracion@portero.local` |
| 09 · Plataforma | métricas, edificios, usuarios, invitaciones de administración | `admin@portero.local` |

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
