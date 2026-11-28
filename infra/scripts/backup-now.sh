#!/bin/sh
# Hace un respaldo inmediato (además del diario automático). Correr desde la raíz del repo en el VPS:
#   sh infra/scripts/backup-now.sh
set -e
docker compose -f docker-compose.prod.yml --env-file .env.prod exec backup /backup.sh
echo "Respaldos disponibles:"
ls -lh backups/last/ 2>/dev/null || ls -lh backups/
