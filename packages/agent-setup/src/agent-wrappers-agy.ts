import path from "node:path";
import { SANDBOX_CREDENTIAL_PLACEHOLDER } from "@superset/shared/constants";
import {
	buildWrapperScript,
	createWrapper,
	DYNAMIC_NOTIFY_PATH_MARKER,
	getManagedNotifyHookCommand,
} from "./agent-wrappers-common";
import {
	ensureManagedJsonHooks,
	getManagedJsonHooksContent,
	type ManagedJsonHooksSpec,
	removeManagedJsonHooks,
} from "./managed-json-hooks";
import { resolveUserHomeDir } from "./paths";

/** Named hook set in agy's hooks.json; the file is keyed by these names. */
export const AGY_HOOKS_NAME = "superset-status";

/**
 * agy event → lifecycle event the notify script sends. agy's payload names no
 * event, so the command carries it. PreInvocation fires before every model
 * call, so it re-asserts working after a tool call or an approval. PreToolUse
 * is absent: it must return a decision, and a hook that prints none denies
 * the tool call.
 */
const AGY_MANAGED_EVENTS = {
	PreInvocation: "Start",
	Stop: "Stop",
} as const;

const AGY_HOOK_TIMEOUT_SECONDS = 10;

interface AgyHookEntry {
	type?: string;
	command?: string;
	[key: string]: unknown;
}

/** User-level hooks file, shared by the agy TUI and its backend. */
export function getAgyHooksJsonPath(): string {
	return path.join(resolveUserHomeDir(), ".gemini", "config", "hooks.json");
}

const agyHooksSpec: ManagedJsonHooksSpec<AgyHookEntry> = {
	fileLabel: "Antigravity hooks.json",
	agentLabel: "Antigravity",
	getFilePath: getAgyHooksJsonPath,
	eventsContainerKey: AGY_HOOKS_NAME,
	desiredEntriesByEvent: Object.fromEntries(
		Object.entries(AGY_MANAGED_EVENTS).map(([agyEvent, eventType]) => [
			agyEvent,
			[
				{
					type: "command",
					command: getManagedNotifyHookCommand("agy", eventType),
					timeout: AGY_HOOK_TIMEOUT_SECONDS,
				},
			],
		]),
	),
	cleanEntry: (entry) =>
		entry.command?.includes(DYNAMIC_NOTIFY_PATH_MARKER) ? null : entry,
	dropEmptyContainerOnRemove: true,
};

export function getAgyHooksJsonContent(): string | null {
	return getManagedJsonHooksContent(agyHooksSpec);
}

export function createAgyHooksJson(): void {
	ensureManagedJsonHooks(agyHooksSpec);
}

export function removeAgyManagedHooks(): void {
	removeManagedJsonHooks(agyHooksSpec);
}

/**
 * A cloud box holds no Google sign-in, so agy uses the person's Gemini API key
 * from the router. The cache file selects the key for `agy acp`, which ignores
 * `--settings`. An exported key or endpoint is the person's own and stays.
 */
export function buildAgyRouterBlock(placeholder: string): string {
	return `if [ -n "$SUPERSET_SANDBOX_WORKSPACE_ID" ]; then
  export AGY_CLI_DISABLE_AUTO_UPDATE="\${AGY_CLI_DISABLE_AUTO_UPDATE:-1}"
  superset_router_url=""
  if [ -n "$SUPERSET_HOME_DIR" ] && [ -n "$SUPERSET_ORGANIZATION_ID" ] \\
    && [ "\${GEMINI_API_KEY:-${placeholder}}" = "${placeholder}" ] \\
    && { [ -z "$GOOGLE_GEMINI_BASE_URL" ] || [ -n "$GEMINI_API_KEY" ]; }; then
    superset_router_url="$(cat "$SUPERSET_HOME_DIR/state/agent-router-agy-$SUPERSET_ORGANIZATION_ID" 2>/dev/null)"
  fi
  if [ -n "$superset_router_url" ]; then
    export GOOGLE_GEMINI_BASE_URL="$superset_router_url/agy"
    export GEMINI_API_KEY="${placeholder}"
    superset_agy_auth="$HOME/.gemini/antigravity-cli/cache/acp-auth-state.json"
    if [ ! -e "$superset_agy_auth" ]; then
      mkdir -p "\${superset_agy_auth%/*}" \\
        && printf '%s' '{"methodId":"gemini-api-key"}' > "$superset_agy_auth"
    fi
    superset_agy_settings="1"
    for superset_agy_arg in "$@"; do
      case "$superset_agy_arg" in
        --) break ;;
        --settings|--settings=*) superset_agy_settings="" ;;
      esac
    done
    if [ -n "$superset_agy_settings" ]; then
      set -- --settings '{"modelProvider":"gemini"}' "$@"
    fi
  fi
fi

`;
}

export function createAgyWrapper(): void {
	createWrapper(
		"agy",
		buildWrapperScript("agy", 'exec "$REAL_BIN" "$@"', {
			agentId: "agy",
			reportExit: true,
			beforeLaunch: buildAgyRouterBlock(SANDBOX_CREDENTIAL_PLACEHOLDER),
		}),
	);
}
