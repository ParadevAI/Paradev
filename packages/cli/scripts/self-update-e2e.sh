#!/usr/bin/env bash
#
# End-to-end test of the host-service self-update (system.update) against a
# built CLI distribution. Two scenarios, each on its own copy of the dist:
#
#   rollback  A decoy answers the health check with a different version.
#             The original runtime and host must be restored.
#   success   The manifest and link identify the new host. Both scenarios
#             must preserve the project and preexisting backup.
#
# Neither scenario touches the production cloud or the relay: RELAY_URL is unset so the
# host never registers, HOME is a scratch dir so agent provisioning never
# writes to the real profile, and the loopback PSK is the only auth used.
#
# Usage: self-update-e2e.sh <dist-dir> <target-version>
#   <dist-dir>        extracted distribution root (bin/, lib/, share/)
#   <target-version>  a cli-v<version> release with a managed runtime
set -euo pipefail

DIST="$(cd "${1:?usage: self-update-e2e.sh <dist-dir> <target-version>}" && pwd)"
TARGET="${2:?usage: self-update-e2e.sh <dist-dir> <target-version>}"
SCRATCH="$(mktemp -d "${TMPDIR:-/tmp}/superset-self-update-e2e.XXXXXX")"
TEST_HOME="$SCRATCH/home"
mkdir -p "$TEST_HOME"
export HOME="$TEST_HOME"
unset SUPERSET_HOME_DIR PARADEV_HOME_DIR
ORG="00000000-0000-4000-8000-0000000000aa"
SECRET="e2e-secret"
HSPID=""
DECOY=""
API_PID=""

log() { echo "[self-update-e2e] $*" >&2; }
fail() { log "FAIL: $*"; exit 1; }

cleanup() {
  [[ -n "$API_PID" ]] && kill "$API_PID" 2>/dev/null || true
  [[ -n "$DECOY" ]] && kill "$DECOY" 2>/dev/null || true
  pkill -f "$SCRATCH" 2>/dev/null || true
  rm -rf "$SCRATCH"
}
trap cleanup EXIT

new_port() {
  "$DIST/lib/node" -e 'const s=require("net").createServer();s.listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close()})'
}

# Local authorization fixture. The lifecycle test uses real host/CLI binaries;
# cloud owner/member enforcement is covered separately by router tests.
CLOUD_PORT="$(new_port)"
cat >"$SCRATCH/auth-api.cjs" <<'JS'
const http = require("node:http");
const port = Number(process.argv[2]);
const organizationId = process.argv[3];
http.createServer((req,res) => {
 const url = new URL(req.url,"http://localhost");
 if (url.pathname !== "/api/trpc/host.authorizeUpdate") {res.writeHead(404);res.end();return;}
 const input=JSON.parse(url.searchParams.get("input"));
 const data=input["0"]?.json ?? input.json;
 const allowed=req.headers.authorization === "Bearer e2e.owner.jwt" && data.organizationId === organizationId && data.userId === "e2e-owner";
 const result={result:{data:{json:{allowed}}}};
 res.setHeader("content-type","application/json");res.end(JSON.stringify(url.searchParams.has("batch")?[result]:result));
}).listen(port,"127.0.0.1");
JS
"$DIST/lib/node" "$SCRATCH/auth-api.cjs" "$CLOUD_PORT" "$ORG" &
API_PID=$!

# boot_host <root> <state-dir> <port> <logfile>
boot_host() {
  local root="$1" state="$2" port="$3" logfile="$4"
  mkdir -p "$state"
  env -i \
    PATH=/usr/sbin:/usr/bin:/sbin:/bin \
    HOME="$TEST_HOME" SHELL=/bin/bash \
    ORGANIZATION_ID="$ORG" AUTH_TOKEN="e2e.owner.jwt" \
    SUPERSET_API_URL="http://127.0.0.1:$CLOUD_PORT" \
    PORT="$port" HOST_SERVICE_PORT="$port" HOST_SERVICE_SECRET="$SECRET" \
    HOST_DB_PATH="$state/host.db" \
    HOST_MIGRATIONS_FOLDER="$root/share/migrations" \
    NODE_EXTRA_CA_CERTS="${NODE_EXTRA_CA_CERTS:-}" \
    SUPERSET_HOST_INSTALL_SOURCE=cli \
    SUPERSET_HOME_DIR="$TEST_HOME/.paradev" \
    "$root/bin/superset-host" >"$logfile" 2>&1 &
  HSPID=$!
  # What `superset start --daemon` would have written.
  cat >"$state/manifest.json" <<JSON
{"pid":$HSPID,"endpoint":"http://127.0.0.1:$port","authToken":"$SECRET","startedAt":$(date +%s)000,"organizationId":"$ORG"}
JSON
}

health() { curl -fsS -m 2 -H "Authorization: Bearer $SECRET" "http://127.0.0.1:$1/trpc/health.check" 2>/dev/null; }
json_field() { "$DIST/lib/node" -e 'let d="";process.stdin.on("data",c=>d+=c).on("end",()=>{const j=JSON.parse(d);const v=process.argv[1].split(".").reduce((o,k)=>o?.[k],j);console.log(v===undefined?"":typeof v==="object"?JSON.stringify(v):v)})' "$1"; }

await_healthy() {
  for _ in $(seq 1 120); do
    if health "$1" >/dev/null; then return 0; fi
    sleep 0.5
  done
  return 1
}

start_update() {
  curl -fsS -m 15 -X POST -H "x-superset-user-id: e2e-owner" -H "Authorization: Bearer $SECRET" -H "content-type: application/json" \
    "http://127.0.0.1:$1/trpc/system.update" -d "{\"json\":{\"version\":\"$TARGET\",\"force\":true}}"
}

update_status() { curl -fsS -m 2 -H "Authorization: Bearer $SECRET" "http://127.0.0.1:$1/trpc/system.updateStatus" 2>/dev/null; }

# Wait for the old process to stop answering updateStatus (it closed its
# listener) or to report a failure before the swap.
await_download_done() {
  local port="$1"
  for _ in $(seq 1 600); do
    kill -0 "$HSPID" 2>/dev/null || return 0
    local body
    if ! body="$(update_status "$port")"; then return 0; fi
    local phase; phase="$(printf '%s' "$body" | json_field result.data.json.phase)"
    if [[ "$phase" == "failed" ]]; then
      fail "update failed before the swap: $(printf '%s' "$body" | json_field result.data.json.error)"
    fi
    sleep 1
  done
  fail "download never finished"
}

install_fixture() {
  local root="$1" prefix
  prefix="$(dirname "$root")"
  mkdir -p "$prefix/projects" "$root.bak" "$root.failed"
  printf personal >"$prefix/projects/work"
  printf backup >"$root.bak/work"
  printf failed >"$root.failed/work"
  cp -R "$DIST" "$prefix/staged"
  "$DIST/lib/node" "$DIST/lib/install.mjs" "$root" "$prefix/staged" "$("$DIST/bin/superset" --version)"
}

check_fixture() {
  [[ "$(cat "$(dirname "$1")/projects/work")" == personal ]] || fail "project lost"
  [[ "$(cat "$1.bak/work")" == backup ]] || fail "backup lost"
  [[ "$(cat "$1.failed/work")" == failed ]] || fail "failed directory lost"
  if compgen -G "$1.backup-*" > /dev/null; then fail "runtime backup left behind"; fi
}

# ── Scenario 1: rollback ────────────────────────────────────────────────
log "=== scenario: rollback ==="
ROOT_A="$SCRATCH/a/runtime"
install_fixture "$ROOT_A"
STATE_A="$SCRATCH/a/state"; PORT_A="$(new_port)"
ORIGINAL_HASH="$(cat "$ROOT_A/.paradev-runtime")"
boot_host "$ROOT_A" "$STATE_A" "$PORT_A" "$SCRATCH/a/host.log"
await_healthy "$PORT_A" || { cat "$SCRATCH/a/host.log" >&2; fail "host A never healthy"; }
log "host A healthy on $PORT_A (pid $HSPID), version $(health "$PORT_A" | json_field result.data.json.version), installSource $(health "$PORT_A" | json_field result.data.json.installSource)"

# Answer once, then release the port for the restored host.
"$DIST/lib/node" -e '
  const port = Number(process.argv[1]);
  const http = require("node:http");
  const s = http.createServer((req, res) => {
    res.setHeader("Connection", "close");
    if (req.url !== "/trpc/health.check") { res.writeHead(503); res.end(); return; }
    res.end(JSON.stringify({result:{data:{json:{status:"ok",version:"wrong"}}}}));
    s.close();
  });
  s.on("error", e => {
    if (e.code !== "EADDRINUSE") throw e;
    setTimeout(() => s.listen(port,"127.0.0.1"),50);
  });
  s.listen(port,"127.0.0.1");
' "$PORT_A" &
DECOY=$!

log "starting update (expect rollback)…"
start_update "$PORT_A" | json_field result.data.json.phase | grep -q downloading || fail "update did not start"
await_download_done "$PORT_A"
log "waiting for rollback"
for _ in $(seq 1 240); do
  kill -0 "$HSPID" 2>/dev/null || break
  sleep 1
done
kill -0 "$HSPID" 2>/dev/null && fail "updater process still alive after rollback window"
kill "$DECOY" 2>/dev/null || true; DECOY=""
grep -q "rolling back" "$SCRATCH/a/host.log" || { tail -30 "$SCRATCH/a/host.log" >&2; fail "no rollback logged"; }
[[ "$(json_field outcome <"$STATE_A/host-update.json")" == "rolled-back" ]] || fail "marker is not rolled-back: $(cat "$STATE_A/host-update.json")"
check_fixture "$ROOT_A"
[[ "$(cat "$ROOT_A/.paradev-runtime")" == "$ORIGINAL_HASH" ]] || fail "install root was not restored to the original tree"
RESTORED_PID="$(json_field pid <"$STATE_A/manifest.json")"
[[ "$(health "$PORT_A" | json_field result.data.json.pid)" == "$RESTORED_PID" ]] || fail "rollback health is not the restored process"
log "rollback OK: tree restored, marker rolled-back, restored PID verified"
pkill -f "$ROOT_A" 2>/dev/null || true

# ── Scenario 2: success ─────────────────────────────────────────────────
log "=== scenario: success ==="
ROOT_B="$SCRATCH/b/runtime"
install_fixture "$ROOT_B"
STATE_B="$SCRATCH/b/state"; PORT_B="$(new_port)"
boot_host "$ROOT_B" "$STATE_B" "$PORT_B" "$SCRATCH/b/host.log"
await_healthy "$PORT_B" || { cat "$SCRATCH/b/host.log" >&2; fail "host B never healthy"; }
OLD_PID="$HSPID"
BEFORE="$(health "$PORT_B")"
log "host B healthy on $PORT_B (pid $OLD_PID), version $(printf '%s' "$BEFORE" | json_field result.data.json.version), installSource $(printf '%s' "$BEFORE" | json_field result.data.json.installSource)"

log "starting update to ${TARGET}…"
start_update "$PORT_B" | json_field result.data.json.phase | grep -q downloading || fail "update did not start"
await_download_done "$PORT_B"
log "old listener closed; waiting for the successor"
await_healthy "$PORT_B" || { tail -40 "$SCRATCH/b/host.log" >&2; fail "successor never healthy"; }
AFTER="$(health "$PORT_B")"
NEW_VERSION="$(printf '%s' "$AFTER" | json_field result.data.json.version)"
[[ "$NEW_VERSION" == "$TARGET" ]] || fail "successor reports $NEW_VERSION, wanted $TARGET"
for _ in $(seq 1 60); do kill -0 "$OLD_PID" 2>/dev/null || break; sleep 0.5; done
kill -0 "$OLD_PID" 2>/dev/null && fail "old process $OLD_PID still alive"
[[ "$(json_field outcome <"$STATE_B/host-update.json")" == "updated" ]] || fail "marker is not updated: $(cat "$STATE_B/host-update.json")"
MANIFEST_PID="$(json_field pid <"$STATE_B/manifest.json")"
[[ "$MANIFEST_PID" != "$OLD_PID" ]] || fail "manifest still points at the old pid"
kill -0 "$MANIFEST_PID" 2>/dev/null || fail "manifest pid $MANIFEST_PID is not alive"
[[ "$(json_field authToken <"$STATE_B/manifest.json")" == "$SECRET" ]] || fail "manifest lost its token"
check_fixture "$ROOT_B"
"$ROOT_B/bin/superset" --version | grep -q "$TARGET" || fail "bin/superset is not $TARGET"
log "success OK: $(printf '%s' "$BEFORE" | json_field result.data.json.version) → $NEW_VERSION, manifest pid $MANIFEST_PID, backup removed"
log "successor health: $AFTER"
kill "$MANIFEST_PID" 2>/dev/null || true
log "ALL PASSED"
