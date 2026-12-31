# SUPERSET_* wins so existing overrides keep working; PARADEV_* fills in when it is unset.
SUPERSET_TERMINAL_ID="${SUPERSET_TERMINAL_ID:-${PARADEV_TERMINAL_ID:-}}"
SUPERSET_TAB_ID="${SUPERSET_TAB_ID:-${PARADEV_TAB_ID:-}}"
SUPERSET_PANE_ID="${SUPERSET_PANE_ID:-${PARADEV_PANE_ID:-}}"
SUPERSET_WORKSPACE_PATH="${SUPERSET_WORKSPACE_PATH:-${PARADEV_WORKSPACE_PATH:-}}"
SUPERSET_ENV="${SUPERSET_ENV:-${PARADEV_ENV:-}}"
# The wrapper uses Codex's process-scoped TUI session log for Start/permission
# events. Avoid tailing global rollout files: concurrent Codex sessions share
# that directory.
_superset_debug_enabled="0"
case "$SUPERSET_DEBUG_HOOKS" in
  1|true|TRUE|True|yes|YES|on|ON) _superset_debug_enabled="1" ;;
esac
if [ "$_superset_debug_enabled" != "1" ] && { [ "$SUPERSET_ENV" = "development" ] || [ "$NODE_ENV" = "development" ]; }; then
  _superset_debug_enabled="1"
fi

_superset_notify_path="{{NOTIFY_PATH}}"
_superset_debug_log="${SUPERSET_HOOK_DEBUG_LOG:-/tmp/superset-codex-hooks.log}"
_superset_has_superset_context="0"
[ -n "$SUPERSET_TERMINAL_ID$SUPERSET_TAB_ID$SUPERSET_PANE_ID" ] && _superset_has_superset_context="1"
SUPERSET_CODEX_SESSION_WATCHER_PID=""
_superset_codex_args=()

_superset_debug() {
  [ "$_superset_debug_enabled" = "1" ] || return 0
  printf '%s [codex-wrapper] %s\n' "$(date -u '+%Y-%m-%dT%H:%M:%SZ' 2>/dev/null || date)" "$*" >> "$_superset_debug_log" 2>/dev/null || true
}

_superset_toml_escape() {
  local _superset_value="$1"
  _superset_value="${_superset_value//\\/\\\\}"
  _superset_value="${_superset_value//\"/\\\"}"
  printf '%s' "$_superset_value"
}

_superset_configure_project_trust() {
  [ -n "${SUPERSET_WORKSPACE_PATH:-}" ] || return 0

  local _superset_workspace_codex_home="$SUPERSET_WORKSPACE_PATH/.codex"
  [ -f "$_superset_workspace_codex_home/config.toml" ] || return 0

  local _superset_workspace_path_toml
  _superset_workspace_path_toml="$(_superset_toml_escape "$SUPERSET_WORKSPACE_PATH")"
  _superset_codex_args+=("-c" "projects={\"$_superset_workspace_path_toml\"={trust_level=\"trusted\"}}")
  _superset_debug "using trusted workspace Codex project config path=$SUPERSET_WORKSPACE_PATH"
}

_superset_configure_project_trust
_superset_codex_args+=({{IMAGE_HOOK_ARGS}})

# The box firewall rewrites headers and breaks WebSocket upgrades, so stay on HTTP.
_superset_configure_router() {
  [ -n "${SUPERSET_HOME_DIR:-}" ] && [ -n "${SUPERSET_ORGANIZATION_ID:-}" ] && [ -z "${OPENAI_BASE_URL:-}" ] || return 0
  [ -n "${SUPERSET_SANDBOX_WORKSPACE_ID:-}" ] || [ -x "{{SUPERSET_BIN}}" ] || return 0
  [ "${SUPERSET_CHAT_ACCOUNT:-}" != local ] || return 0
  [ -n "${SUPERSET_CHAT_ACCOUNT:-}" ] || [ ! -e "$SUPERSET_HOME_DIR/state/agent-local-default-codex" ] || return 0
  # The user's own provider stays. "openai" is Codex's default, not their own.
  grep -sE '^[[:space:]]*model_provider[[:space:]]*=' "${CODEX_HOME:-$HOME/.codex}/config.toml" \
    | grep -qvE "^[[:space:]]*model_provider[[:space:]]*=[[:space:]]*(\"openai\"|'openai')[[:space:]]*(#.*)?\$" && return 0
  local _superset_router_file="$SUPERSET_HOME_DIR/state/agent-router-codex-$SUPERSET_ORGANIZATION_ID"
  local _superset_router_url
  _superset_router_url="$(cat "$_superset_router_file" 2>/dev/null)"
  [ -n "$_superset_router_url" ] || return 0

  local _superset_router_headers=",http_headers={\"x-superset-organization-id\"=\"$(_superset_toml_escape "$SUPERSET_ORGANIZATION_ID")\""
  if [ -n "${SUPERSET_CHAT_ACCOUNT:-}" ]; then
    [[ "$SUPERSET_CHAT_ACCOUNT" =~ ^router:[a-zA-Z0-9_-]+$ ]] || exit 1
    _superset_router_headers+=",\"x-pdev-account\"=\"${SUPERSET_CHAT_ACCOUNT#router:}\""
  fi
  _superset_router_headers+="}"
  local _superset_router_auth
  if [ -n "${SUPERSET_SANDBOX_WORKSPACE_ID:-}" ]; then
    _superset_router_auth=",experimental_bearer_token=\"{{ROUTER_PLACEHOLDER}}\""
  else
    _superset_router_auth=",auth={command=\"$(_superset_toml_escape "{{SUPERSET_BIN}}")\",args=[\"auth\",\"token\"],refresh_interval_ms=600000}"
  fi
  _superset_codex_args+=(
    "-c" "model_provider=\"paradev-router\""
    "-c" "model_providers.paradev-router={name=\"Paradev router\",base_url=\"$(_superset_toml_escape "$_superset_router_url")/codex\",wire_api=\"responses\",supports_websockets=false,requires_openai_auth=false$_superset_router_headers$_superset_router_auth}"
  )
  unset SUPERSET_CHAT_ACCOUNT
  _superset_on_router="1"
  _superset_debug "routing Codex through $_superset_router_url"
}

_superset_on_router="0"
_superset_configure_router
if [[ "${SUPERSET_CHAT_ACCOUNT:-}" == router:* ]]; then exit 1; fi
unset SUPERSET_CHAT_ACCOUNT

_superset_session_changes_provider() {
  local _superset_rollout _superset_session_provider _superset_session_on_router="0"
  _superset_rollout="$(find -L "${CODEX_HOME:-$HOME/.codex}/sessions" -type f -name "rollout-*-$1*.jsonl" 2>/dev/null | sort | tail -n 1)"
  [ -n "$_superset_rollout" ] || return 1
  _superset_session_provider="$(head -n 1 "$_superset_rollout" 2>/dev/null | grep -oE '"model_provider":"[^"]+"' | head -n 1)"
  [ -n "$_superset_session_provider" ] || return 1
  [ "$_superset_session_provider" = '"model_provider":"paradev-router"' ] && _superset_session_on_router="1"
  [ "$_superset_session_on_router" != "$_superset_on_router" ]
}

# Codex refuses to resume a session on another model provider, but can fork it with its history.
_superset_uuid='^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$'
_superset_launch_args=()
_superset_find_resume="1"
_superset_prev_arg=""
for _superset_arg in "$@"; do
  case "$_superset_arg" in
    --|exec|e) _superset_find_resume="0" ;;
  esac
  if [ "$_superset_find_resume" = "1" ] && [ "$_superset_prev_arg" = "resume" ] && [[ "$_superset_arg" =~ $_superset_uuid ]]; then
    _superset_find_resume="0"
    if _superset_session_changes_provider "$_superset_arg"; then
      _superset_launch_args[${#_superset_launch_args[@]}-1]="fork"
      _superset_debug "model provider changed, forking session $_superset_arg"
    fi
  fi
  _superset_launch_args+=("$_superset_arg")
  _superset_prev_arg="$_superset_arg"
done
set -- "${_superset_launch_args[@]}"

_superset_child_pids_for() {
  if command -v pgrep >/dev/null 2>&1; then
    pgrep -P "$1" 2>/dev/null || true
    return 0
  fi
  ps -axo pid=,ppid= 2>/dev/null | awk -v ppid="$1" '$2 == ppid { print $1 }' 2>/dev/null || true
}

_superset_cleanup_session_watcher() {
  if [ -n "$SUPERSET_CODEX_SESSION_WATCHER_PID" ]; then
    _superset_watcher_pid="$SUPERSET_CODEX_SESSION_WATCHER_PID"
    _superset_child_pids="$(_superset_child_pids_for "$_superset_watcher_pid" | tr '\n' ' ')"
    for _superset_child_pid in $_superset_child_pids; do
      kill -TERM "$_superset_child_pid" >/dev/null 2>&1 || true
    done
    kill -TERM "$_superset_watcher_pid" >/dev/null 2>&1 || true
    sleep 0.2
    _superset_child_pids="$_superset_child_pids $(_superset_child_pids_for "$_superset_watcher_pid" | tr '\n' ' ')"
    for _superset_child_pid in $_superset_child_pids; do
      kill -KILL "$_superset_child_pid" >/dev/null 2>&1 || true
    done
    kill -KILL "$_superset_watcher_pid" >/dev/null 2>&1 || true
    _superset_debug "session watcher cleanup signaled pid=$_superset_watcher_pid"
    SUPERSET_CODEX_SESSION_WATCHER_PID=""
  fi
}

_superset_exit_trap() {
  _superset_status=$?
  trap - EXIT HUP INT TERM
  _superset_cleanup_session_watcher
  exit "$_superset_status"
}

trap _superset_exit_trap EXIT HUP INT TERM

if [ "$_superset_has_superset_context" = "1" ] && [ -f "$_superset_notify_path" ]; then
  export CODEX_TUI_RECORD_SESSION="${CODEX_TUI_RECORD_SESSION:-1}"
  export CODEX_TUI_SESSION_LOG_PATH="${TMPDIR:-/tmp}/superset-codex-session-$$_$(date +%s).jsonl"
  _superset_debug "session watcher starting terminalId=$SUPERSET_TERMINAL_ID tabId=$SUPERSET_TAB_ID paneId=$SUPERSET_PANE_ID log=$CODEX_TUI_SESSION_LOG_PATH notify=$_superset_notify_path"

  (
    _superset_notify="$_superset_notify_path"
    _superset_session_log="$CODEX_TUI_SESSION_LOG_PATH"

    _superset_emit_event() {
      _superset_payload=$(printf '{"hook_event_name":"%s"}' "$1")
      _superset_debug "emitting $1 via $_superset_notify"
      bash "$_superset_notify" "$_superset_payload" >/dev/null 2>&1 || true
    }

    _superset_i=0
    while [ ! -f "$_superset_session_log" ] && [ "$_superset_i" -lt 200 ]; do
      _superset_i=$((_superset_i + 1))
      sleep 0.1
    done
    if [ ! -f "$_superset_session_log" ]; then
      _superset_debug "session log not found path=$_superset_session_log"
      exit 0
    fi
    _superset_debug "watching session=$_superset_session_log"

    tail -n +1 -F "$_superset_session_log" 2>/dev/null | while IFS= read -r _superset_line; do
      case "$_superset_line" in
        *'"dir":"from_tui"'*'"kind":"op"'*'"UserTurn"'*) _superset_emit_event "Start" ;;
        *'_approval_request"'*) _superset_emit_event "PermissionRequest" ;;
      esac
    done
  ) 2>/dev/null &
  SUPERSET_CODEX_SESSION_WATCHER_PID=$!
  _superset_debug "session watcher pid=$SUPERSET_CODEX_SESSION_WATCHER_PID"
else
  _superset_notify_exists="0"
  [ -f "$_superset_notify_path" ] && _superset_notify_exists="1"
  _superset_debug "session watcher disabled hasSupersetContext=$_superset_has_superset_context terminalId=$SUPERSET_TERMINAL_ID tabId=$SUPERSET_TAB_ID paneId=$SUPERSET_PANE_ID notifyExists=$_superset_notify_exists notify=$_superset_notify_path"
fi

# Native hooks separate the main Stop event from SubagentStop. Do not inject
# Codex's legacy notify callback: it reports both as agent-turn-complete without
# parent metadata, so Superset cannot filter subagent completions.
#
# Codex gates each hooks.json entry behind per-hook trust, and an untrusted
# hook is silently skipped — losing the Stop hook, Superset's only completion
# signal for Codex, while the session watcher above still reports Start. The
# builtin launch commands pass the bypass themselves; append it for every
# other launch (manual `codex`, stale host agent configs, custom presets)
# unless the caller already did — codex rejects the flag when repeated. Hooks
# the user explicitly disabled stay disabled; the bypass only skips the trust
# gate.
_superset_bypass_hook_trust="--dangerously-bypass-hook-trust"
for _superset_arg in "$@"; do
  # Tokens past `--` are prompt text, never flags — stop scanning there so a
  # prompt that mentions the flag doesn't suppress the real one.
  [ "$_superset_arg" = "--" ] && break
  if [ "$_superset_arg" = "--dangerously-bypass-hook-trust" ]; then
    _superset_bypass_hook_trust=""
    break
  fi
done
unset SUPERSET_CODEX_DEFAULT_MODE_QUESTIONS SUPERSET_CODEX_PROFILE
_superset_default_mode_questions_setting() {
  case "${1// /}" in
    features.default_mode_request_user_input=true) export SUPERSET_CODEX_DEFAULT_MODE_QUESTIONS=1 ;;
    features.default_mode_request_user_input=false) export SUPERSET_CODEX_DEFAULT_MODE_QUESTIONS=0 ;;
  esac
}
_superset_prev_arg=""
for _superset_arg in "$@"; do
  [ "$_superset_arg" = "--" ] && break
  case "$_superset_prev_arg" in
    -c|--config) _superset_default_mode_questions_setting "$_superset_arg" ;;
    -p|--profile) export SUPERSET_CODEX_PROFILE="$_superset_arg" ;;
    --enable) [ "$_superset_arg" = default_mode_request_user_input ] && export SUPERSET_CODEX_DEFAULT_MODE_QUESTIONS=1 ;;
    --disable) [ "$_superset_arg" = default_mode_request_user_input ] && export SUPERSET_CODEX_DEFAULT_MODE_QUESTIONS=0 ;;
  esac
  case "$_superset_arg" in
    --config=*) _superset_default_mode_questions_setting "${_superset_arg#--config=}" ;;
    --profile=*) export SUPERSET_CODEX_PROFILE="${_superset_arg#--profile=}" ;;
    --enable=default_mode_request_user_input) export SUPERSET_CODEX_DEFAULT_MODE_QUESTIONS=1 ;;
    --disable=default_mode_request_user_input) export SUPERSET_CODEX_DEFAULT_MODE_QUESTIONS=0 ;;
  esac
  _superset_prev_arg="$_superset_arg"
done
"$REAL_BIN" "${_superset_codex_args[@]}" --enable hooks ${_superset_bypass_hook_trust:+"$_superset_bypass_hook_trust"} "$@"
SUPERSET_CODEX_STATUS=$?
_superset_debug "codex exited status=$SUPERSET_CODEX_STATUS"

_superset_cleanup_session_watcher

# Current Codex releases have a native SessionEnd hook. Keep this wrapper
# report as a compatibility fallback for older releases that do not: v2
# binding teardown is idempotent, so a duplicate from a current release is
# harmless. Only report a normal exit (status < 128); a signal death (SIGHUP
# from a killed pty/daemon) must stay unreported so the session remains a
# resume candidate. The signal traps above bypass this line entirely.
if [ "$_superset_has_superset_context" = "1" ] && [ -f "$_superset_notify_path" ] && [ "$SUPERSET_CODEX_STATUS" -lt 128 ]; then
  _superset_debug "emitting SessionEnd status=$SUPERSET_CODEX_STATUS"
  bash "$_superset_notify_path" '{"hook_event_name":"SessionEnd"}' >/dev/null 2>&1 || true
fi

trap - EXIT HUP INT TERM
exit "$SUPERSET_CODEX_STATUS"
