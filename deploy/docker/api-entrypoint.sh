#!/bin/sh
# Refresh the catalog source files inside the (possibly volume-mounted) data/sources directory.
# user.json (owner-supplied sources) is created only when missing and is never overwritten.
set -eu
SRC=/opt/ada/sources-catalog
DST=/app/apps/api/data/sources
mkdir -p "$DST"
for f in "$SRC"/*.json; do
  name=$(basename "$f")
  if [ "$name" = "user.json" ] && [ -e "$DST/user.json" ]; then continue; fi
  cp -f "$f" "$DST/$name"
done
mkdir -p "$(dirname "${ADA_DB_PATH:-/data/ada.db}")" "${ADA_IMG_CACHE_DIR:-/cache/img}" "${ADA_SOCIAL_CACHE_DIR:-/cache/social}"
exec "$@"
