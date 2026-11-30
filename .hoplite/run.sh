#!/usr/bin/env bash
# Managed Preview stack: local DB containers, API, web, and a single-origin
# proxy on the preview port. The sandbox restarts between turns, so all of it
# has to come up from this one script.
set -euo pipefail
cd "$(dirname "$0")/.."

set -a
# shellcheck disable=SC1091
. ./.env
set +a

PREVIEW_PORT="${WEB_PORT:-3000}"
export PREVIEW_PORT
export PREVIEW_WEB_PORT="${PREVIEW_WEB_PORT:-3020}"

docker compose -p "${LOCAL_DB_PROJECT:-superset-workspace}" -f docker-compose.yml up -d

echo "[run] waiting for neon-proxy on :${LOCAL_NEON_PROXY_PORT}"
for _ in $(seq 1 60); do
	if curl -s --max-time 3 -X POST "http://localhost:${LOCAL_NEON_PROXY_PORT}/sql" \
		-H "Neon-Connection-String: ${DATABASE_URL}" \
		-H "Content-Type: application/json" \
		-d '{"query":"select 1","params":[]}' | grep -q '"rows"'; then
		break
	fi
	sleep 1
done

pids=()
cleanup() { kill "${pids[@]}" 2>/dev/null || true; }
trap cleanup EXIT INT TERM

(cd apps/api && exec bun run dev) &
pids+=($!)
(cd apps/web && WEB_PORT="$PREVIEW_WEB_PORT" exec bun run dev) &
pids+=($!)
bun .hoplite/preview-proxy.ts &
pids+=($!)

wait -n
