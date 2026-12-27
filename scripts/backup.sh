#!/usr/bin/env bash
# Logical backup of the EsportsGrid database with simple retention.
# Usage: DATABASE_URL=postgres://... ./scripts/backup.sh [backup_dir] [keep_days]
# Restore: pg_restore --clean --if-exists --no-owner -d "$DATABASE_URL" backups/esportsgrid-YYYYmmdd-HHMMSS.dump
set -euo pipefail
: "${DATABASE_URL:?Set DATABASE_URL to the database to back up}"
DIR="${1:-./backups}"
KEEP_DAYS="${2:-14}"
mkdir -p "$DIR"
OUT="$DIR/esportsgrid-$(date -u +%Y%m%d-%H%M%S).dump"
pg_dump --format=custom --no-owner --no-privileges "$DATABASE_URL" -f "$OUT"
# A dump that cannot be listed is not a backup.
pg_restore --list "$OUT" > /dev/null
find "$DIR" -name 'esportsgrid-*.dump' -mtime +"$KEEP_DAYS" -delete
echo "Backup written: $OUT ($(du -h "$OUT" | cut -f1))"
