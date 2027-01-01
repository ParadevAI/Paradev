import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { quoteSingleShell } from "@superset/shared/agent-prompt-launch";
import { SANDBOX_CREDENTIAL_PLACEHOLDER } from "@superset/shared/constants";
import {
	buildClaudeRouterBlock,
	buildDefaultAccountResolver,
	buildWrapperScript,
	createWrapper,
	getManagedArtifactGuardHookCommand,
	getManagedNotifyHookCommand,
	isManagedArtifactGuardCommand,
	isManagedNotifyCommand,
	removeOwnedFileIfMarked,
	writeFileIfChanged,
} from "./agent-wrappers-common";
import { getArtifactGuardScriptPath } from "./artifact-guard-hook";
import { getCodexImageHookArgs } from "./codex-image-hook";
import { getTemplatePath } from "./config";
import { managedAgentBinaryPath } from "./managed-agent-binaries";
import {
	buildNestedDesiredEntries,
	cleanNestedHookDefinition,
	ensureManagedJsonHooks,
	getManagedJsonHooksContent,
	type ManagedJsonHooksSpec,
	removeManagedJsonHooks,
} from "./managed-json-hooks";
import { getNotifyScriptPath } from "./notify-hook";
import {
	getBinDir,
	getOpenCodeConfigDir,
	getOpenCodePluginDir,
	getOpenCodeTuiPluginDir,
	resolveUserHomeDir,
} from "./paths";

export const OPENCODE_PLUGIN_FILE = "superset-notify.js";

const OPENCODE_PLUGIN_SIGNATURE = "// Superset opencode plugin";
const OPENCODE_PLUGIN_VERSION = "v11";
export const OPENCODE_PLUGIN_MARKER = `${OPENCODE_PLUGIN_SIGNATURE} ${OPENCODE_PLUGIN_VERSION}`;
const OPENCODE_TUI_PLUGIN_SIGNATURE = "// Superset opencode tui plugin";
export const OPENCODE_TUI_PLUGIN_MARKER = `${OPENCODE_TUI_PLUGIN_SIGNATURE} v2`;

/**
 * Returns the environment-scoped OpenCode plugin path under Superset home.
 */
export function getOpenCodePluginPath(): string {
	return path.join(getOpenCodePluginDir(), OPENCODE_PLUGIN_FILE);
}

export function getOpenCodeTuiPluginPath(): string {
	return path.join(getOpenCodeTuiPluginDir(), "tui.js");
}

/** OpenCode config that only lists our plugins. The wrapper adds it to the user's. */
export function getOpenCodePluginConfigPath(): string {
	return path.join(getOpenCodeConfigDir(), "superset-config.json");
}

/** @see https://opencode.ai/docs/plugins */
export function getOpenCodeGlobalPluginPath(): string {
	const xdgConfigHome = process.env.XDG_CONFIG_HOME?.trim();
	const configHome = xdgConfigHome?.length
		? xdgConfigHome
		: path.join(resolveUserHomeDir(), ".config");
	return path.join(configHome, "opencode", "plugin", OPENCODE_PLUGIN_FILE);
}

// ---------------------------------------------------------------------------
// Claude ~/.claude/settings.json direct merge (no wrapper needed)
// ---------------------------------------------------------------------------

interface ClaudeHookDefinition {
	matcher?: string;
	hooks?: Array<{ type: "command"; command: string; [key: string]: unknown }>;
	[key: string]: unknown;
}

/** Shell command written into Claude's global hook config. */
export function getClaudeManagedHookCommand(): string {
	return getManagedNotifyHookCommand("claude");
}

export const CLAUDE_ARTIFACT_GUARD_EVENT = "PreToolUse";
export const CLAUDE_ARTIFACT_GUARD_MATCHER = "Artifact";

/**
 * Returns the global Claude settings path used for native hook registration.
 */
export function getClaudeGlobalSettingsJsonPath(): string {
	return path.join(resolveUserHomeDir(), ".claude", "settings.json");
}

// StopFailure is the API-error hook; it fires while the session stays alive,
// unlike Stop. SubagentStart/SubagentStop feed the per-terminal subagent
// roster; the notify script routes them by their agent_id, never as the
// terminal's own lifecycle. An MCP elicitation dialog (form or URL) fires no
// PermissionRequest. Elicitation fires when it opens; the Notification subtype
// follows seconds later and is all that older Claude Code versions send.
const CLAUDE_MANAGED_EVENTS: Record<string, { matcher?: string }> = {
	SessionStart: {},
	SessionEnd: {},
	UserPromptSubmit: {},
	Stop: {},
	StopFailure: {},
	SubagentStart: {},
	SubagentStop: {},
	PostToolUse: { matcher: "*" },
	PostToolUseFailure: { matcher: "*" },
	PermissionRequest: { matcher: "*" },
	Elicitation: {},
	ElicitationResult: {},
	Notification: { matcher: "elicitation_dialog|elicitation_url_dialog" },
};

function claudeHooksSpec(
	notifyScriptPath: string,
	artifactGuardScriptPath: string = getArtifactGuardScriptPath(),
): ManagedJsonHooksSpec<ClaudeHookDefinition> {
	const desiredEntriesByEvent = buildNestedDesiredEntries<ClaudeHookDefinition>(
		CLAUDE_MANAGED_EVENTS,
		getClaudeManagedHookCommand(),
	);
	desiredEntriesByEvent[CLAUDE_ARTIFACT_GUARD_EVENT] = [
		...(desiredEntriesByEvent[CLAUDE_ARTIFACT_GUARD_EVENT] ?? []),
		{
			matcher: CLAUDE_ARTIFACT_GUARD_MATCHER,
			hooks: [
				{ type: "command", command: getManagedArtifactGuardHookCommand() },
			],
		},
	];
	return {
		fileLabel: "Claude settings.json",
		agentLabel: "Claude",
		getFilePath: getClaudeGlobalSettingsJsonPath,
		eventsContainerKey: "hooks",
		desiredEntriesByEvent,
		cleanEntry: (definition) =>
			cleanNestedHookDefinition(
				definition,
				(command) =>
					isManagedNotifyCommand(command, notifyScriptPath) ||
					isManagedArtifactGuardCommand(command, artifactGuardScriptPath),
			),
		dropEmptyContainerOnRemove: true,
	};
}

/**
 * Reads existing ~/.claude/settings.json, merges our hook definitions
 * (identified by notify script path), and preserves any user-defined hooks
 * and all non-hook settings.
 *
 * Claude Code uses the same nested hook structure as Droid:
 *   { hooks: { EventName: [{ matcher?, hooks: [{ type, command }] }] } }
 */
export function getClaudeGlobalSettingsJsonContent(
	notifyScriptPath: string,
): string | null {
	return getManagedJsonHooksContent(claudeHooksSpec(notifyScriptPath));
}

/**
 * Writes Superset hook definitions directly into ~/.claude/settings.json.
 * This ensures hooks work regardless of whether the binary wrapper is in PATH,
 * matching the approach used for Cursor, Gemini, Droid, and Mastra.
 */
export function createClaudeSettingsJson(): void {
	ensureManagedJsonHooks(claudeHooksSpec(getNotifyScriptPath()));
}

/**
 * Removes Superset-managed hook entries from ~/.claude/settings.json,
 * preserving user hooks and all non-hook settings. No-op when the file does
 * not exist — teardown must never create config files.
 */
export function removeClaudeManagedHooks(): void {
	removeManagedJsonHooks(claudeHooksSpec(getNotifyScriptPath()));
}

/**
 * Merges Superset hooks into `<configDir>/settings.json` for a secondary
 * Claude profile (CLAUDE_CONFIG_DIR account). Without this, agents launched
 * on a non-default account would lose lifecycle/status hooks — Claude reads
 * settings exclusively from the active config dir.
 */
export function ensureClaudeManagedHooksAt(configDir: string): void {
	ensureManagedJsonHooks({
		...claudeHooksSpec(getNotifyScriptPath()),
		getFilePath: () => path.join(configDir, "settings.json"),
	});
}

// ---------------------------------------------------------------------------
// Codex ~/.codex/hooks.json direct merge
// ---------------------------------------------------------------------------

/**
 * Returns the global Codex hooks.json path used for fallback hook registration.
 */
export function getCodexGlobalHooksJsonPath(): string {
	return path.join(resolveUserHomeDir(), ".codex", "hooks.json");
}

// SubagentStart/SubagentStop fire for spawn_agent children (multi_agent is
// on by default); the notify script forwards them to the subagent roster.
const CODEX_MANAGED_EVENTS: Record<string, { matcher?: string }> = {
	SessionStart: {},
	SessionEnd: {},
	UserPromptSubmit: {},
	// A planning question blocks on user input; resume working after its answer.
	// Match only this tool so ordinary tool calls never signal a waiting state.
	PreToolUse: { matcher: "^request_user_input$" },
	// Command, patch and MCP tool approvals; the TUI session log records none of them.
	PermissionRequest: { matcher: "*" },
	// Reassert working state after any tool call so a cleared or missed Start
	// self-heals during a turn, matching Claude's lifecycle behavior.
	PostToolUse: { matcher: "*" },
	Stop: {},
	Interrupt: {},
	SubagentStart: {},
	SubagentStop: {},
};

function codexHooksSpec(
	notifyScriptPath: string,
): ManagedJsonHooksSpec<ClaudeHookDefinition> {
	return {
		fileLabel: "Codex hooks.json",
		agentLabel: "Codex",
		getFilePath: getCodexGlobalHooksJsonPath,
		eventsContainerKey: "hooks",
		// Guarded on SUPERSET_HOME_DIR so the hook is a no-op in codex sessions
		// launched outside Superset terminals. Superset terminals without the
		// PATH wrapper still export SUPERSET_HOME_DIR, so the outside-wrapper
		// fallback this file provides keeps working.
		desiredEntriesByEvent: buildNestedDesiredEntries(
			CODEX_MANAGED_EVENTS,
			getManagedNotifyHookCommand("codex"),
		),
		cleanEntry: (definition) =>
			cleanNestedHookDefinition(definition, (command) =>
				isManagedNotifyCommand(command, notifyScriptPath),
			),
		dropEmptyContainerOnRemove: true,
	};
}

/**
 * Reads existing ~/.codex/hooks.json, merges our hook definitions
 * (identified by notify script path), and preserves any user-defined hooks.
 * Stale Superset-managed commands are stripped from every event, including
 * events we no longer manage natively (e.g. from older builds).
 *
 * Codex hooks.json uses the same nested structure as Claude/Droid:
 *   { hooks: { EventName: [{ matcher?, hooks: [{ type, command }] }] } }
 *
 * Superset uses native Codex hooks as the durable lifecycle integration path.
 * Recent Codex builds no longer emit the older session-log shapes our wrapper
 * watcher depended on, so we register prompt/tool lifecycle hooks directly in
 * ~/.codex/hooks.json and treat the wrapper session-log watcher as best-effort
 * compatibility for older releases.
 */
export function getCodexGlobalHooksJsonContent(
	notifyScriptPath: string,
): string | null {
	return getManagedJsonHooksContent(codexHooksSpec(notifyScriptPath));
}

/**
 * Writes Superset hook definitions directly into ~/.codex/hooks.json.
 * This provides a fallback notification path that works even when the
 * binary wrapper is not in PATH (e.g. user runs codex from outside
 * a Superset terminal).
 */
export function createCodexHooksJson(): void {
	ensureManagedJsonHooks(codexHooksSpec(getNotifyScriptPath()));
}

/**
 * Removes Superset-managed hook entries from ~/.codex/hooks.json, preserving
 * user hooks. No-op when the file does not exist.
 */
export function removeCodexManagedHooks(): void {
	removeManagedJsonHooks(codexHooksSpec(getNotifyScriptPath()));
}

/**
 * Merges Superset hooks into `<codexHome>/hooks.json` for a secondary Codex
 * home (CODEX_HOME account) — same rationale as ensureClaudeManagedHooksAt.
 */
export function ensureCodexManagedHooksAt(codexHome: string): void {
	ensureManagedJsonHooks({
		...codexHooksSpec(getNotifyScriptPath()),
		getFilePath: () => path.join(codexHome, "hooks.json"),
	});
}

// ---------------------------------------------------------------------------
// Wrappers and OpenCode plugin
// ---------------------------------------------------------------------------

/**
 * Renders the OpenCode plugin file content with the current notify script path.
 */
export function getOpenCodePluginContent(notifyPath: string): string {
	const template = fs.readFileSync(
		getTemplatePath("opencode-plugin.template.js"),
		"utf-8",
	);
	return template
		.replace("{{MARKER}}", OPENCODE_PLUGIN_MARKER)
		.replace("{{NOTIFY_PATH}}", notifyPath);
}

export function getOpenCodeTuiPluginContent(notifyPath: string): string {
	const template = fs.readFileSync(
		getTemplatePath("opencode-tui-plugin.template.js"),
		"utf-8",
	);
	return template
		.replace("{{MARKER}}", OPENCODE_TUI_PLUGIN_MARKER)
		.replace("{{NOTIFY_PATH}}", () => JSON.stringify(notifyPath));
}

/**
 * V1 reads `plugin` and skips `plugins`. V2 reads both, and ignores the V1
 * entry because it is a file, not a directory.
 */
function getOpenCodePluginConfigContent(): string {
	return JSON.stringify({
		$schema: "https://opencode.ai/config.json",
		plugin: [pathToFileURL(getOpenCodePluginPath()).href],
		plugins: [getOpenCodeTuiPluginDir()],
	});
}

/**
 * Wrapper for Claude: forwards SUPERSET_* env vars into the agent process
 * tree and follows the Usage-tab account switch at launch time. Hooks live
 * in ~/.claude/settings.json (createClaudeSettingsJson).
 */
export function createClaudeWrapper(): void {
	const script = buildWrapperScript(
		"claude",
		`exec "$REAL_BIN" "\${_superset_claude_args[@]}" "$@"`,
		{
			agentId: "claude",
			beforeLaunch: `${buildDefaultAccountResolver(
				"CLAUDE_CONFIG_DIR",
				"default-claude-config-dir",
				"SUPERSET_AMBIENT_CLAUDE_CONFIG_DIR",
			)}${buildClaudeRouterBlock(
				supersetBinPath(),
				SANDBOX_CREDENTIAL_PLACEHOLDER,
			)}`,
			fallbackBinary: managedAgentBinaryPath("claude"),
		},
	);
	createWrapper("claude", script);
}

/**
 * Creates the Codex wrapper that enables native hooks and session-log signals,
 * and follows the Usage-tab account switch at launch time.
 */
export function createCodexWrapper(): void {
	const notifyPath = getNotifyScriptPath();
	const script = buildWrapperScript(
		"codex",
		buildCodexWrapperExecLine(notifyPath),
		{
			agentId: "codex",
			beforeLaunch: buildDefaultAccountResolver(
				"CODEX_HOME",
				"default-codex-home",
				"SUPERSET_AMBIENT_CODEX_HOME",
			),
			fallbackBinary: managedAgentBinaryPath("codex"),
		},
	);
	createWrapper("codex", script);
}

function supersetBinPath(): string {
	return path.join(getBinDir(), "superset");
}

/**
 * Builds the Codex wrapper exec block from the shell template.
 */
export function buildCodexWrapperExecLine(
	notifyPath: string,
	supersetBin = supersetBinPath(),
): string {
	const template = fs.readFileSync(
		getTemplatePath("codex-wrapper-exec.template.sh"),
		"utf-8",
	);
	return template
		.replaceAll("{{NOTIFY_PATH}}", notifyPath)
		.replaceAll("{{SUPERSET_BIN}}", supersetBin)
		.replaceAll("{{ROUTER_PLACEHOLDER}}", SANDBOX_CREDENTIAL_PLACEHOLDER)
		.replaceAll("{{IMAGE_HOOK_ARGS}}", () =>
			getCodexImageHookArgs().map(quoteSingleShell).join(" "),
		);
}

/**
 * Writes to environment-specific path only, NOT the global path.
 * Global path causes dev/prod conflicts when both are running.
 */
export function createOpenCodePlugin(): void {
	const pluginPath = getOpenCodePluginPath();
	const notifyPath = getNotifyScriptPath();
	const content = getOpenCodePluginContent(notifyPath);
	const changed = writeFileIfChanged(pluginPath, content, 0o644);
	writeFileIfChanged(
		getOpenCodePluginConfigPath(),
		getOpenCodePluginConfigContent(),
		0o644,
	);
	(changed ? console.log : console.debug)(
		`[agent-setup] ${changed ? "Updated" : "Verified"} OpenCode plugin`,
	);
}

export function createOpenCodeTuiPlugin(): void {
	const pluginDir = getOpenCodeTuiPluginDir();
	fs.mkdirSync(pluginDir, { recursive: true });
	// V2 only loads a configured plugin that has a server entry, so add an empty one.
	writeFileIfChanged(
		path.join(pluginDir, "server.js"),
		'export default { id: "superset-notify", setup() {} };\n',
		0o644,
	);
	writeFileIfChanged(
		path.join(pluginDir, "package.json"),
		`${JSON.stringify({
			name: "superset-notify",
			version: "1.0.0",
			type: "module",
			exports: { "./server": "./server.js", "./tui": "./tui.js" },
		})}\n`,
		0o644,
	);
	const content = getOpenCodeTuiPluginContent(getNotifyScriptPath());
	const changed = writeFileIfChanged(
		getOpenCodeTuiPluginPath(),
		content,
		0o644,
	);
	(changed ? console.log : console.debug)(
		`[agent-setup] ${changed ? "Updated" : "Verified"} OpenCode TUI plugin`,
	);
}

export function removeOpenCodeTuiPlugin(): void {
	removeOwnedFileIfMarked(
		getOpenCodeTuiPluginPath(),
		OPENCODE_TUI_PLUGIN_SIGNATURE,
		"OpenCode TUI plugin",
	);
	if (fs.existsSync(getOpenCodeTuiPluginPath())) return;
	for (const file of ["server.js", "package.json"]) {
		fs.rmSync(path.join(getOpenCodeTuiPluginDir(), file), { force: true });
	}
}

/**
 * Removes stale global plugin written by older versions.
 * Only removes if the file contains our signature to avoid deleting user plugins.
 */
export function cleanupGlobalOpenCodePlugin(): void {
	try {
		const globalPluginPath = getOpenCodeGlobalPluginPath();
		if (!fs.existsSync(globalPluginPath)) return;

		const content = fs.readFileSync(globalPluginPath, "utf-8");
		if (content.includes(OPENCODE_PLUGIN_SIGNATURE)) {
			fs.unlinkSync(globalPluginPath);
			console.log(
				"[agent-setup] Removed stale global OpenCode plugin to prevent dev/prod conflicts",
			);
		}
	} catch (error) {
		console.warn(
			"[agent-setup] Failed to cleanup global OpenCode plugin:",
			error,
		);
	}
}

/**
 * Adds our plugins without setting `OPENCODE_CONFIG_DIR`, which OpenCode V2
 * uses instead of the user's own config directory.
 *
 * V2's background server may have started outside Superset, without our config.
 * The TUI reads `OPENCODE_CLI_CONFIG_CONTENT` itself, so it covers that case.
 * It replaces the `plugins` list in the user's `cli.json`, so skip it when they
 * have one.
 *
 * With both config variables taken, only V1 still needs `OPENCODE_CONFIG_DIR`,
 * and there it adds to the user's config. The version check is slow, so it runs
 * only in that case.
 */
function buildOpenCodeWrapperExecLine(): string {
	const configPath = quoteSingleShell(getOpenCodePluginConfigPath());
	const configContent = quoteSingleShell(getOpenCodePluginConfigContent());
	const configDir = quoteSingleShell(getOpenCodeConfigDir());
	const cliConfigContent = quoteSingleShell(
		JSON.stringify({ plugins: [getOpenCodeTuiPluginDir()] }),
	);
	return `if [ -z "$OPENCODE_CONFIG" ]; then
  export OPENCODE_CONFIG=${configPath}
elif [ -z "$OPENCODE_CONFIG_CONTENT" ]; then
  export OPENCODE_CONFIG_CONTENT=${configContent}
elif [ -z "$OPENCODE_CONFIG_DIR" ]; then
  case "$("$REAL_BIN" --version 2>/dev/null)" in
    1.*) export OPENCODE_CONFIG_DIR=${configDir} ;;
  esac
fi
_superset_opencode_dir="\${OPENCODE_CONFIG_DIR:-\${XDG_CONFIG_HOME:-$HOME/.config}/opencode}"
if [ -z "$OPENCODE_CLI_CONFIG_CONTENT" ] && ! grep -qs '"plugins"[[:space:]]*:' "$_superset_opencode_dir/cli.json"; then
  export OPENCODE_CLI_CONFIG_CONTENT=${cliConfigContent}
fi
exec "$REAL_BIN" "$@"`;
}

export function createOpenCodeWrapper(): void {
	const script = buildWrapperScript(
		"opencode",
		buildOpenCodeWrapperExecLine(),
		{ agentId: "opencode" },
	);
	createWrapper("opencode", script);
}
