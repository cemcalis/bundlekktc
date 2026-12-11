#!/usr/bin/env bash
# Online SQLite backup of the production database (safe while the API runs) -> ./backups/ada-YYYYMMDD-HHMM.db.gz
# Run from cron on the host, e.g.:  15 3 * * *  cd /opt/ada && deploy/backup-db.sh
# Keeps the 14 newest backups. Copy ./backups off the server (rsync/rclone) or a dead disk takes both.
set -euo pipefail
cd "$(dirname "$0")/.."
COMPOSE=(docker compose -f deploy/docker-compose.yml --env-file deploy/.env.production)
OUT=backups
mkdir -p "$OUT"
STAMP=$(date +%Y%m%d-%H%M)
"${COMPOSE[@]}" exec -T api node -e '
const Database = require("better-sqlite3");
const db = new Database(process.env.ADA_DB_PATH || "/data/ada.db", { readonly: true });
db.backup("/tmp/backup.db").then(() => { db.close(); console.log("ok"); }).catch((e) => { console.error(e); process.exit(1); });
'
"${COMPOSE[@]}" exec -T api cat /tmp/backup.db | gzip -9 > "$OUT/ada-$STAMP.db.gz"
"${COMPOSE[@]}" exec -T api rm -f /tmp/backup.db
ls -1t "$OUT"/ada-*.db.gz | tail -n +15 | xargs -r rm -f
echo "backup written: $OUT/ada-$STAMP.db.gz"
