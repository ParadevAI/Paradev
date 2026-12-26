#!/usr/bin/env bash
# superset-memguard SIGKILLs the largest dev process under memory pressure, and
# `next dev` then exits without a log line. Starts the API again once it has run.
# Usage: api-restart.sh ROOT_DIR LOG_DIR
set -uo pipefail

ROOT_DIR="$1"
LOG_DIR="$2"
API_DEV="apps/api/node_modules/.bin/[n]ext dev"
QUICK_EXIT_S=60
MAX_QUICK_EXITS=5

api_running() { pgrep -f "$API_DEV" >/dev/null; }

until api_running; do sleep 5; done
quick_exits=0
while sleep 5; do
  api_running && continue
  echo "dev-stack: api dev exited at $(date -u +%T), restarting; see $LOG_DIR/memguard.log"
  started=$SECONDS
  (cd "$ROOT_DIR" && bunx turbo run dev --filter=@superset/api --only)
  if (( SECONDS - started < QUICK_EXIT_S )); then
    quick_exits=$(( quick_exits + 1 ))
  else
    quick_exits=0
  fi
  if (( quick_exits >= MAX_QUICK_EXITS )); then
    echo "dev-stack: api dev exited ${quick_exits} times in a row within ${QUICK_EXIT_S} s of start; not restarting it again"
    exit 1
  fi
done
