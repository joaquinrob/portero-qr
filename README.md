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

## Ramas

- `main`: lo que se presenta. Solo recibe merges desde `dev`.
- `dev`: integración. Cada noche se unen acá las ramas personales y se prueba.
- `feature/<apellido>`: rama de trabajo de cada integrante, sale de `dev`.

## Stack

Next.js (PWA) · NestJS · PostgreSQL + Prisma · Socket.IO · WebRTC + coturn · Web Push · MQTT · Docker Compose
