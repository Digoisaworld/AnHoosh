#!/usr/bin/env bash
set -Eeuo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
if [[ ! -f .env ]]; then echo "Missing .env" >&2; exit 1; fi
BACKUP_DIR="${ANHOOSH_BACKUP_DIR:-$ROOT/backups}"
RETENTION_DAYS="${ANHOOSH_BACKUP_RETENTION_DAYS:-14}"
mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
TMP="$BACKUP_DIR/anhoosh-$STAMP.sql.gz.tmp"
OUT="$BACKUP_DIR/anhoosh-$STAMP.sql.gz"
docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --no-acl' | gzip -9 > "$TMP"
gzip -t "$TMP"
mv "$TMP" "$OUT"
chmod 600 "$OUT"
find "$BACKUP_DIR" -type f -name 'anhoosh-*.sql.gz' -mtime +"$RETENTION_DAYS" -delete
echo "Backup created: $OUT"
