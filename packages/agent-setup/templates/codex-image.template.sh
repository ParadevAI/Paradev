#!/bin/bash
{{MARKER}}
# Asks the host-service for a smaller copy of the image Codex is about to open.
# No output means that Codex opens the original.
SUPERSET_TERMINAL_ID="${SUPERSET_TERMINAL_ID:-${PARADEV_TERMINAL_ID:-}}"
SUPERSET_HOME_DIR="${SUPERSET_HOME_DIR:-${PARADEV_HOME_DIR:-}}"
SUPERSET_HOST_AGENT_HOOK_URL="${SUPERSET_HOST_AGENT_HOOK_URL:-${PARADEV_HOST_AGENT_HOOK_URL:-}}"

INPUT=$(cat)
[ -n "$SUPERSET_TERMINAL_ID" ] || exit 0

# Apple ships a universal /usr/bin/curl; a PATH curl can be the wrong arch.
CURL_BIN=/usr/bin/curl
[ -x "$CURL_BIN" ] || CURL_BIN=$(command -v curl)
[ -n "$CURL_BIN" ] || exit 0

# The env URL can name a dead port after a host-service restart; the manifests are current.
ENDPOINTS="${{{ENDPOINT_ENV}}:-} ${SUPERSET_HOST_AGENT_HOOK_URL%/trpc/notifications.hook}"
for MANIFEST_FILE in "${SUPERSET_HOME_DIR:-$HOME/{{APP_HOME_DIR_NAME}}}"/host/*/manifest.json; do
  [ -f "$MANIFEST_FILE" ] || continue
  ENDPOINTS="$ENDPOINTS $(grep -oE '"endpoint"[[:space:]]*:[[:space:]]*"[^"]*"' "$MANIFEST_FILE" | head -n 1 | grep -oE '"[^"]*"$' | tr -d '"')"
done

SEEN=""
for ENDPOINT in $ENDPOINTS; do
  case " $SEEN " in *" $ENDPOINT "*) continue ;; esac
  SEEN="$SEEN $ENDPOINT"
  RESPONSE=$(printf '%s' "$INPUT" | "$CURL_BIN" -sX POST "$ENDPOINT{{HOOK_PATH}}" \
    --connect-timeout 1 --max-time 10 \
    -H "Content-Type: application/json" \
    -H "{{TERMINAL_HEADER}}: $SUPERSET_TERMINAL_ID" \
    --data-binary @- -w "|%{http_code}" 2>/dev/null)
  case "${RESPONSE##*|}" in
    200) printf '%s\n' "${RESPONSE%|*}"; exit 0 ;;
    204) exit 0 ;;
  esac
done
exit 0
