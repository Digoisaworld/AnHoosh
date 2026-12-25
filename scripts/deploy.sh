#!/usr/bin/env bash
set -Eeuo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
[[ -f .env ]] || { echo "Missing .env; run node scripts/bootstrap-production.mjs first." >&2; exit 1; }
command -v docker >/dev/null || { echo "Docker is required." >&2; exit 1; }
docker compose version >/dev/null
docker compose config --quiet
if docker compose ps --status running --services | grep -qx db; then
  ./scripts/backup-db.sh
fi
git pull --ff-only origin main
docker compose build
docker compose --profile production up -d --remove-orphans
docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -f /docker-entrypoint-initdb.d/005_anhoosh_standalone_ai_prompt.sql'
WEB_BIND="$(docker compose port web 80)"
for attempt in $(seq 1 40); do
  if curl -fsS "http://${WEB_BIND}/healthz" >/dev/null; then
    echo "AnHoosh deployment is healthy."
    exit 0
  fi
  sleep 3
done
docker compose ps
docker compose logs --tail=120 web hoosh-api
echo "Deployment health check failed." >&2
exit 1
