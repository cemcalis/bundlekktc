#!/usr/bin/env bash
# Serialize pnpm mutations across parallel agents.
# Usage: scripts/with-pnpm-lock.sh pnpm --filter @ada/api add zod
set -u
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
LOCK_DIR="$ROOT/.locks/pnpm"
mkdir -p "$ROOT/.locks"
tries=0
until mkdir "$LOCK_DIR" 2>/dev/null; do
  tries=$((tries+1))
  if [ "$tries" -gt 400 ]; then echo "with-pnpm-lock: timed out waiting for lock" >&2; exit 99; fi
  # reclaim stale locks older than 15 minutes
  if [ -n "$(find "$LOCK_DIR" -maxdepth 0 -mmin +15 2>/dev/null)" ]; then rmdir "$LOCK_DIR" 2>/dev/null; fi
  sleep 3
done
trap 'rmdir "$LOCK_DIR" 2>/dev/null' EXIT INT TERM
cd "$ROOT" && "$@"
