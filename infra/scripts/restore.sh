#!/bin/sh
# Restaura la base desde un respaldo. BORRA los datos actuales.
#   sh infra/scripts/restore.sh backups/daily/portero-20261128.sql.gz
set -e

FILE="$1"
if [ -z "$FILE" ] || [ ! -f "$FILE" ]; then
  echo "Uso: sh infra/scripts/restore.sh <archivo .sql.gz>"
  echo "Respaldos disponibles:"
  ls -1 backups/daily/ 2>/dev/null || true
  exit 1
fi

COMPOSE="docker compose -f docker-compose.prod.yml --env-file .env.prod"
. ./.env.prod

printf "Esto reemplaza TODOS los datos actuales por %s. Escribí SI para continuar: " "$FILE"
read -r answer
[ "$answer" = "SI" ] || { echo "Cancelado."; exit 1; }

echo "Deteniendo la API..."
$COMPOSE stop api

echo "Restaurando..."
$COMPOSE exec -T postgres psql -U "$POSTGRES_USER" -d postgres -c "DROP DATABASE IF EXISTS \"$POSTGRES_DB\" WITH (FORCE);"
$COMPOSE exec -T postgres psql -U "$POSTGRES_USER" -d postgres -c "CREATE DATABASE \"$POSTGRES_DB\";"
gunzip -c "$FILE" | $COMPOSE exec -T postgres psql -q -U "$POSTGRES_USER" -d "$POSTGRES_DB"

echo "Levantando la API..."
$COMPOSE start api
echo "Listo."
