#!/bin/bash
{{MARKER}}
# SUPERSET_* wins so existing overrides keep working; PARADEV_* fills in when it is unset.
SUPERSET_TERMINAL_ID="${SUPERSET_TERMINAL_ID:-${PARADEV_TERMINAL_ID:-}}"
SUPERSET_TAB_ID="${SUPERSET_TAB_ID:-${PARADEV_TAB_ID:-}}"
SUPERSET_PANE_ID="${SUPERSET_PANE_ID:-${PARADEV_PANE_ID:-}}"
SUPERSET_WORKSPACE_ID="${SUPERSET_WORKSPACE_ID:-${PARADEV_WORKSPACE_ID:-}}"
SUPERSET_HOME_DIR="${SUPERSET_HOME_DIR:-${PARADEV_HOME_DIR:-}}"
SUPERSET_HOST_AGENT_HOOK_URL="${SUPERSET_HOST_AGENT_HOOK_URL:-${PARADEV_HOST_AGENT_HOOK_URL:-}}"
SUPERSET_ENV="${SUPERSET_ENV:-${PARADEV_ENV:-}}"
# CLI agent lifecycle hook — POSTs an AgentIdentity payload to the
# host-service endpoint.

# Apple ships a universal /usr/bin/curl; a PATH curl can be the wrong arch (x86_64 Anaconda on Apple Silicon).
CURL_BIN=/usr/bin/curl
[ -x "$CURL_BIN" ] || CURL_BIN=$(command -v curl)

# Codex passes JSON as argv; Claude/Mastra/Droid/Kimi/Grok pipe via stdin.
if [ -n "$1" ]; then
  INPUT="$1"
else
  INPUT=$(cat)
fi

# Agent hook configs are global, so this can fire in sessions launched
# outside Superset terminals (including via stale entries from older
# installs). Only Superset terminals set SUPERSET_* vars; the agent-supplied
# payload alone must never dispatch.
[ -n "$SUPERSET_TERMINAL_ID" ] || [ -n "$SUPERSET_TAB_ID" ] || exit 0

# Which agent this event belongs to. A Superset wrapper exports
# SUPERSET_AGENT_ID for the process it launches (first-wins, so a CLI an
# agent runs from a tool call keeps the terminal's identity), and every
# hook config Superset writes inlines SUPERSET_HOOK_HARNESS, the harness
# whose config fired. The two can disagree: cursor-agent replays
# ~/.claude/settings.json, so Claude's config fires inside a Cursor session;
# and Claude's Bash tool running `codex exec` fires Codex's config under a
# Claude terminal. Neither is this terminal's lifecycle — the replay is
# covered by Cursor's own hooks and the nested run belongs to a child
# process — so a foreign harness's event is dropped rather than allowed to
# relabel the terminal (and hand its session id to the wrong agent's
# resume). A config firing with no wrapper identity at all names the agent
# itself: the binary was resolved from the system PATH.
AGENT_ID="$SUPERSET_AGENT_ID"
if [ -z "$AGENT_ID" ]; then
  # cursor-agent stamps CURSOR_AGENT/CURSOR_CLI/CURSOR_VERSION into its env;
  # without a wrapper that is the only sign Claude's config is being replayed.
  if [ "$SUPERSET_HOOK_HARNESS" = "claude" ] && { [ -n "$CURSOR_AGENT" ] || [ -n "$CURSOR_CLI" ] || [ -n "$CURSOR_VERSION" ]; }; then
    exit 0
  fi
  AGENT_ID="$SUPERSET_HOOK_HARNESS"
elif [ -n "$SUPERSET_HOOK_HARNESS" ] && [ "$SUPERSET_HOOK_HARNESS" != "$AGENT_ID" ]; then
  exit 0
fi

# Claude Code and Codex set agent_id only when the hook fires inside a
# subagent (Task tool / spawn_agent). Subagent activity must not drive
# terminal-level agent status, notifications, or the session id binding —
# only the main loop counts. It is forwarded separately so the host can keep
# a per-terminal roster of live subagents (see notifications.hook).
# Snake_case is the Claude schema shared by Codex and most forks; camelCase
# covers harnesses that serialize like Grok. Add an alias here, nothing
# downstream cares which spelling arrived.
# First match only: a key can recur in nested objects (Claude's SubagentStop
# repeats agent_type inside background_tasks), and a multi-line value would
# break the JSON payload built from it.
# Parameter expansion, not a grep pipeline: this runs once per key alias and
# every event, and a process costs about 56ms on Windows against about 1ms on
# a Unix host. The scan skips a `"key"` that is not in key position, which is
# what the regex it replaces did.
json_field() {
  local KEY REST NEXT CAND WS VALUE NEEDLE DQ
  DQ='"'
  for KEY in "$@"; do
    NEEDLE=$DQ$KEY$DQ
    REST=$INPUT
    while :; do
      NEXT=${REST#*$NEEDLE}
      [ "$NEXT" = "$REST" ] && break
      REST=$NEXT
      WS=${REST%%[![:space:]]*}
      CAND=${REST#$WS}
      case $CAND in
        :*) ;;
        *) continue ;;
      esac
      CAND=${CAND#:}
      WS=${CAND%%[![:space:]]*}
      CAND=${CAND#$WS}
      case $CAND in
        $DQ*) ;;
        *) continue ;;
      esac
      CAND=${CAND#$DQ}
      VALUE=${CAND%%$DQ*}
      [ -n "$VALUE" ] && { printf '%s' "$VALUE"; return; }
      break
    done
  done
}
# A tool's own input or result can name an agent too: Claude's Agent tool
# result carries the child's agentId. Claude writes the hook's own fields
# before tool_input, so its markers are read from there.
HOOK_FIELDS="$INPUT"
[ "$AGENT_ID" = "claude" ] && HOOK_FIELDS=${INPUT%%'"tool_input"'*}
SUBAGENT_ID=$(INPUT=$HOOK_FIELDS json_field agent_id agentId)
SUBAGENT_TYPE=$(INPUT=$HOOK_FIELDS json_field agent_type agentType)
# transcript_path is the file the hook ran against (Claude: the parent
# session; Codex: the child's own rollout); agent_transcript_path is the
# child's transcript on SubagentStop. The host derives the child's file from
# them so the subagent pane can follow it, and on a main-loop event keeps
# transcript_path so a handoff reads the session where the harness wrote it.
TRANSCRIPT_PATH=$(json_field transcript_path transcriptPath)
AGENT_TRANSCRIPT_PATH=$(json_field agent_transcript_path agentTranscriptPath)

HOOK_SESSION_ID=$(json_field session_id sessionId conversationId)
RESOURCE_ID=$(json_field resourceId resource_id)
SESSION_ID=${RESOURCE_ID:-$HOOK_SESSION_ID}
if [ -z "$SESSION_ID" ]; then
  # Codex's legacy notify callback (agent-turn-complete) carries the
  # resumable id as thread-id — the same id `codex resume` takes.
  SESSION_ID=$(json_field thread-id thread_id)
fi

# Claude/Mastra/Droid/Kimi use "hook_event_name"; Grok uses camelCase
# "hookEventName" (snake_case values, mapped server-side); Codex uses "type".
# Antigravity's payload names no event, so its hook config sets
# SUPERSET_HOOK_EVENT. It wins over the payload, which carries the user's
# prompt text verbatim.
EVENT_TYPE="$SUPERSET_HOOK_EVENT"
[ -z "$EVENT_TYPE" ] && EVENT_TYPE=$(json_field hook_event_name hookEventName)
if [ -z "$EVENT_TYPE" ]; then
  CODEX_TYPE=$(json_field type)
  case "$CODEX_TYPE" in
    agent-turn-complete|task_complete) EVENT_TYPE="Stop" ;;
    task_started) EVENT_TYPE="Start" ;;
    exec_approval_request|apply_patch_approval_request|request_user_input)
      EVENT_TYPE="PermissionRequest"
      ;;
  esac
fi

# Grok serializes its configured Notification event as lowercase
# "notification". Only subtypes where the agent is blocked waiting on the
# user count: permission_prompt (tool/plan approval) and elicitation_dialog
# (ask_user_question — the common case, since Superset launches grok with
# --always-approve so tool approvals rarely prompt). Keep the case pattern
# in sync with GROK_BLOCKING_NOTIFICATION_TYPES in agent-wrappers-grok.ts.
if [ "$EVENT_TYPE" = "notification" ]; then
  NOTIFICATION_TYPE=$(json_field notificationType notification_type)
  case "$NOTIFICATION_TYPE" in
    permission_prompt|elicitation_dialog) EVENT_TYPE="PermissionRequest" ;;
    *) exit 0 ;;
  esac
fi

# UserPromptSubmit normalizes here; other aliases are mapped server-side
# by mapEventType so the wire stays a single source of truth.
[ "$EVENT_TYPE" = "UserPromptSubmit" ] && EVENT_TYPE="Start"

# Never default to "Stop" on parse failure — silent drop is safer than
# a false completion notification.
[ -z "$EVENT_TYPE" ] && exit 0

DEBUG_HOOKS_ENABLED="0"
if [ -n "$SUPERSET_DEBUG_HOOKS" ]; then
  case "$SUPERSET_DEBUG_HOOKS" in
    1|true|TRUE|True|yes|YES|on|ON) DEBUG_HOOKS_ENABLED="1" ;;
  esac
elif [ "$SUPERSET_ENV" = "development" ] || [ "$NODE_ENV" = "development" ]; then
  DEBUG_HOOKS_ENABLED="1"
fi

debug_log() {
  [ "$DEBUG_HOOKS_ENABLED" = "1" ] || return 0
  printf '%s [notify-hook] %s\n' "$(date -u '+%Y-%m-%dT%H:%M:%SZ' 2>/dev/null || date)" "$*" >> "${SUPERSET_HOOK_DEBUG_LOG:-/tmp/superset-agent-hooks.log}" 2>/dev/null || true
}

# Codex 0.177 fires PreToolUse, then rejects request_user_input outside Plan mode
# unless default_mode_request_user_input is on. Default turns omit turn_context's mode.
codex_collaboration_mode() {
  grep -F "$1" "$TRANSCRIPT_PATH" 2>/dev/null | tail -n 1 \
    | grep -oE '"collaboration_mode":\{"mode":"[a-z_]+"' | head -n 1 | grep -oE '"[a-z_]+"$' | tr -d '"'
}
codex_config_enables_default_mode_questions() {
  awk -v profile="$SUPERSET_CODEX_PROFILE" '
    /^[[:space:]]*#/ { next }
    { line = $0; gsub(/[[:space:]"]/, "", line) }
    line ~ /^\[/ { table = line; gsub(/^\[+|\]+$/, "", table); next }
    table == "" && line ~ /^profile=/ { if (profile == "") { profile = line; sub(/^profile=/, "", profile); sub(/#.*/, "", profile) } next }
    line ~ /(^|[.{,])default_mode_request_user_input=true([,}#]|$)/ {
      key = line; sub(/default_mode_request_user_input=true.*/, "", key); sub(/=\{.*/, ".", key)
      found[++n] = (table == "" ? "" : table ".") key
    }
    END {
      for (i = 1; i <= n; i++) if (found[i] == "features." || (profile != "" && found[i] == "profiles." profile ".features.")) exit 0
      exit 1
    }
  ' "$1" 2>/dev/null
}
codex_default_mode_questions_enabled() {
  case "$SUPERSET_CODEX_DEFAULT_MODE_QUESTIONS" in
    1) return 0 ;;
    0) return 1 ;;
  esac
  codex_config_enables_default_mode_questions "${CODEX_HOME:-$HOME/.codex}/config.toml" && return 0
  codex_config_enables_default_mode_questions "${SUPERSET_CODEX_SYSTEM_CONFIG:-/etc/codex/config.toml}" && return 0
  CODEX_DIR=$(json_field cwd)
  while [ -n "$CODEX_DIR" ]; do
    codex_config_enables_default_mode_questions "$CODEX_DIR/.codex/config.toml" && return 0
    [ "$CODEX_DIR" = "/" ] && break
    CODEX_DIR=$(dirname "$CODEX_DIR")
  done
  return 1
}
if [ "$AGENT_ID" = "codex" ] && [ "$EVENT_TYPE" = "PreToolUse" ] && [ -f "$TRANSCRIPT_PATH" ] \
  && [ "$(json_field tool_name)" = "request_user_input" ]; then
  COLLABORATION_MODE=$(codex_collaboration_mode '"type":"turn_context"')
  [ -n "$COLLABORATION_MODE" ] || COLLABORATION_MODE=$(codex_collaboration_mode '"type":"thread_settings_applied"')
  if [ "$COLLABORATION_MODE" = "default" ] && ! codex_default_mode_questions_enabled; then
    DROP_MESSAGE="dropped request_user_input that Codex rejects in $COLLABORATION_MODE mode terminalId=$SUPERSET_TERMINAL_ID"
    [ "$DEBUG_HOOKS_ENABLED" = "1" ] && echo "[notify-hook] $DROP_MESSAGE" >&2
    debug_log "$DROP_MESSAGE"
    exit 0
  fi
fi

if [ "$DEBUG_HOOKS_ENABLED" = "1" ]; then
  echo "[notify-hook] event=$EVENT_TYPE terminalId=$SUPERSET_TERMINAL_ID agentId=$AGENT_ID subagentId=$SUBAGENT_ID sessionId=$SESSION_ID hookSessionId=$HOOK_SESSION_ID resourceId=$RESOURCE_ID paneId=$SUPERSET_PANE_ID tabId=$SUPERSET_TAB_ID workspaceId=$SUPERSET_WORKSPACE_ID" >&2
fi

json_escape() {
  printf '%s' "$1" | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g'
}

# Resolve the host-service endpoint at call time. SUPERSET_HOST_AGENT_HOOK_URL
# is frozen into the agent's env at terminal creation; after a host-service
# restart on a new port it would point at a dead socket forever (a live
# process's env can't change). Each org's manifest
# (~/.paradev/host/<orgId>/manifest.json) is rewritten with the live endpoint
# on every start, so it never goes stale. Try the env URL first (fast path),
# then every org manifest's endpoint. Only the host that owns this terminal
# answers "ignored":false; probing the other orgs' hosts is a harmless no-op.
#
# Sets HOOK_ACCEPTED=1 when an owning host took the event and
# HOOK_DELIVERED_2XX=1 when any host answered 2xx.
dispatch_to_host() {
  DISPATCH_PAYLOAD="$1"
  HOOK_ACCEPTED="0"
  HOOK_DELIVERED_2XX="0"
  HOOK_CANDIDATE_URLS="$SUPERSET_HOST_AGENT_HOOK_URL"
  for MANIFEST_FILE in "${SUPERSET_HOME_DIR:-$HOME/{{APP_HOME_DIR_NAME}}}"/host/*/manifest.json; do
    [ -f "$MANIFEST_FILE" ] || continue
    MANIFEST_ENDPOINT=$(grep -oE '"endpoint"[[:space:]]*:[[:space:]]*"[^"]*"' "$MANIFEST_FILE" | head -1 | grep -oE '"[^"]*"$' | tr -d '"')
    [ -n "$MANIFEST_ENDPOINT" ] || continue
    HOOK_CANDIDATE_URLS="$HOOK_CANDIDATE_URLS $MANIFEST_ENDPOINT/trpc/notifications.hook"
  done

  SEEN_HOOK_URLS=""
  for HOOK_URL in $HOOK_CANDIDATE_URLS; do
    case " $SEEN_HOOK_URLS " in *" $HOOK_URL "*) continue ;; esac
    SEEN_HOOK_URLS="$SEEN_HOOK_URLS $HOOK_URL"

    RESPONSE=$("$CURL_BIN" -sX POST "$HOOK_URL" \
      --connect-timeout 2 --max-time 5 \
      -H "Content-Type: application/json" \
      -d "$DISPATCH_PAYLOAD" \
      -w "|%{http_code}" 2>/dev/null)
    STATUS_CODE="${RESPONSE##*|}"
    BODY="${RESPONSE%|*}"

    if [ "$DEBUG_HOOKS_ENABLED" = "1" ]; then
      echo "[notify-hook] host-service dispatched status=$STATUS_CODE url=$HOOK_URL" >&2
    fi
    debug_log "host-service status=$STATUS_CODE url=$HOOK_URL body=$BODY"

    # "ignored":false means the owning host accepted and fanned out the event.
    case "$BODY" in
      *'"ignored":false'*|*'"ignored": false'*) HOOK_ACCEPTED="1"; return 0 ;;
    esac
    case "$STATUS_CODE" in
      2*) HOOK_DELIVERED_2XX="1" ;;
    esac
  done
  return 0
}

# Subagent events go to the host-service roster only: no
# session id (a Codex child's session_id is its own thread, never the
# terminal's resumable session), and the raw event name so the host can tell
# a start from a stop.
if [ -n "$SUBAGENT_ID" ]; then
  debug_log "subagent event=$EVENT_TYPE terminalId=$SUPERSET_TERMINAL_ID agentId=$AGENT_ID subagentId=$SUBAGENT_ID subagentType=$SUBAGENT_TYPE"
  [ -n "$SUPERSET_TERMINAL_ID" ] || exit 0
  dispatch_to_host "{\"json\":{\"terminalId\":\"$(json_escape "$SUPERSET_TERMINAL_ID")\",\"eventType\":\"$(json_escape "$EVENT_TYPE")\",\"subagent\":{\"id\":\"$(json_escape "$SUBAGENT_ID")\",\"type\":\"$(json_escape "$SUBAGENT_TYPE")\",\"sessionId\":\"$(json_escape "$HOOK_SESSION_ID")\",\"transcriptPath\":\"$(json_escape "$TRANSCRIPT_PATH")\",\"agentTranscriptPath\":\"$(json_escape "$AGENT_TRANSCRIPT_PATH")\"}}}"
  exit 0
fi

debug_log "event=$EVENT_TYPE terminalId=$SUPERSET_TERMINAL_ID agentId=$AGENT_ID sessionId=$SESSION_ID hookSessionId=$HOOK_SESSION_ID resourceId=$RESOURCE_ID tabId=$SUPERSET_TAB_ID"


PREVIEW_FIELD=""
PREVIEW_KEYS="last_assistant_message last-assistant-message message"
case "$EVENT_TYPE" in
  StopFailure|stop_failure|Failed|failed) PREVIEW_KEYS="error_details error_message message last_assistant_message last-assistant-message" ;;
  PermissionRequest|Elicitation|Notification|notification|PreToolUse|preToolUse|pre_tool_use|exec_approval_request|apply_patch_approval_request|request_user_input) PREVIEW_KEYS="message last_assistant_message last-assistant-message" ;;
esac
case "$EVENT_TYPE" in
  Stop|stop|Interrupt|AfterAgent|agent-turn-complete|task_complete|post_agent|post_agent_turn|StopFailure|stop_failure|Failed|failed|PermissionRequest|Elicitation|Notification|notification|PreToolUse|preToolUse|pre_tool_use|exec_approval_request|apply_patch_approval_request|request_user_input)
    for PREVIEW_KEY in $PREVIEW_KEYS; do
      PREVIEW_VALUE=$(printf '%s' "$INPUT" | grep -oE "\"$PREVIEW_KEY\"[[:space:]]*:[[:space:]]*\"(\\\\.|[^\"\\\\])*\"" | head -n 1 | sed -E 's/^[^:]*:[[:space:]]*//')
      if [ -n "$PREVIEW_VALUE" ] && [ "$PREVIEW_VALUE" != '""' ]; then
        PREVIEW_FIELD=",\"preview\":$PREVIEW_VALUE"
        break
      fi
    done
    ;;
esac

ATTRIBUTION_FIELD=""
[ -n "$SUPERSET_ACCOUNT_ATTRIBUTION_TOKEN" ] && ATTRIBUTION_FIELD=",\"attributionToken\":\"$(json_escape "$SUPERSET_ACCOUNT_ATTRIBUTION_TOKEN")\""
TRANSCRIPT_FIELD=""
[ -n "$TRANSCRIPT_PATH" ] && TRANSCRIPT_FIELD=",\"transcriptPath\":\"$(json_escape "$TRANSCRIPT_PATH")\""
LAUNCH_FIELD=""
[ -n "$SUPERSET_AGENT_LAUNCH_ID" ] && LAUNCH_FIELD=",\"launchId\":\"$(json_escape "$SUPERSET_AGENT_LAUNCH_ID")\""
ACCOUNT_FIELD=""
case "$EVENT_TYPE" in
  Attached|attached|SessionStart|sessionStart|session_start)
    ACCOUNT_PROFILE=""
    ACCOUNT_API_KEY=false
    case "$AGENT_ID" in
      claude)
        ACCOUNT_PROFILE="$CLAUDE_CONFIG_DIR"
        [ -n "$ANTHROPIC_API_KEY" ] && ACCOUNT_API_KEY=true
        if [ -n "$ANTHROPIC_AUTH_TOKEN$ANTHROPIC_BASE_URL$CLAUDE_CODE_USE_BEDROCK$CLAUDE_CODE_USE_VERTEX$CLAUDE_CODE_USE_FOUNDRY" ]; then
          ACCOUNT_PROFILE="__unverified__"
          ACCOUNT_API_KEY=false
        fi
        ;;
      codex)
        ACCOUNT_PROFILE="$CODEX_HOME"
        [ -n "$OPENAI_API_KEY" ] && ACCOUNT_API_KEY=true
        if [ -n "$OPENAI_BASE_URL" ]; then
          ACCOUNT_PROFILE="__unverified__"
          ACCOUNT_API_KEY=false
        fi
        ;;
    esac
    if [ "$AGENT_ID" = "claude" ] || [ "$AGENT_ID" = "codex" ]; then
    ACCOUNT_FIELD=",\"accountProfile\":\"$(json_escape "$ACCOUNT_PROFILE")\",\"apiKey\":$ACCOUNT_API_KEY"
    fi
    ;;
esac

if [ -n "$SUPERSET_TERMINAL_ID" ]; then
  dispatch_to_host "{\"json\":{\"terminalId\":\"$(json_escape "$SUPERSET_TERMINAL_ID")\",\"eventType\":\"$(json_escape "$EVENT_TYPE")\",\"agent\":{\"agentId\":\"$(json_escape "$AGENT_ID")\",\"sessionId\":\"$(json_escape "$SESSION_ID")\"}$PREVIEW_FIELD$ACCOUNT_FIELD$TRANSCRIPT_FIELD$LAUNCH_FIELD$ATTRIBUTION_FIELD}}"
fi

exit 0
