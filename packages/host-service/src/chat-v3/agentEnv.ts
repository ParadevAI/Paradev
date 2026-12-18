import {
	getBinDir,
	getToolsBinDir,
	withPathDirs,
} from "@superset/agent-setup/paths";
import { eq } from "drizzle-orm";
import type { HostDb } from "../db";
import { workspaces } from "../db/schema";
import { getProjectIncludingDeleted } from "../projects/local-project-store";
import { waitForAgentIntegrations } from "../runtime/agent-integrations-ready";
import { waitForSandboxManagedEnv } from "../runtime/sandbox-managed-env";
import { buildHostLaunchEnv, waitForTerminalBaseEnv } from "../terminal/env";
import {
	agentLaunchEnv,
	chatLaunchPresetId,
	type ResolvedHostAgentConfig,
	resolveHostAgentConfig,
} from "../terminal-agents/agent-config";
import { resolveDefaultAccountTerminalEnv } from "../trpc/router/usage/default-account";
import { runEnvCommand } from "./envCommand";

function workspacePaths(
	db: HostDb,
	workspaceId: string,
	projectId?: string,
): { workspacePath: string; rootPath: string } {
	const workspace = db.query.workspaces
		.findFirst({ where: eq(workspaces.id, workspaceId) })
		.sync();
	const resolvedProjectId = workspace?.projectId ?? projectId;
	const project = resolvedProjectId
		? getProjectIncludingDeleted(db, resolvedProjectId)
		: undefined;
	return {
		workspacePath: workspace?.worktreePath ?? "",
		rootPath: project?.repoPath ?? "",
	};
}

/** Paradev's wrappers first; tools the app installed last, so the user's own win. */
function withAppPathDirs(env: Record<string, string>): Record<string, string> {
	return withPathDirs(env, { first: [getBinDir()], last: [getToolsBinDir()] });
}

const CREDENTIAL_KEYS = new Set(["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN"]);

/** Windows env names ignore case, so `anthropic_api_key` is `ANTHROPIC_API_KEY` there. */
function envName(key: string, platform: NodeJS.Platform): string {
	return platform === "win32" ? key.toUpperCase() : key;
}

function withoutCredentials(
	env: Record<string, string>,
	platform: NodeJS.Platform,
): Record<string, string> {
	return Object.fromEntries(
		Object.entries(env).filter(
			([key]) => !CREDENTIAL_KEYS.has(envName(key, platform)),
		),
	);
}

function withoutAmbientKeys(
	env: Record<string, string>,
): Record<string, string> {
	// In a sandbox these are the creator's sign-in, filled in by the firewall.
	if (process.env.SUPERSET_HOST_RUN_MODE === "sandbox") return env;
	return withoutCredentials(env, process.platform);
}

/**
 * The agent config a chat launches under. A config edited to run another CLI
 * since the chat started does not apply: its env belongs to that CLI.
 */
function chatAgentConfig(
	db: HostDb,
	agentConfigId: string | undefined,
	presetId: string | undefined,
): ResolvedHostAgentConfig | null {
	const config = agentConfigId
		? resolveHostAgentConfig(db, agentConfigId)
		: null;
	if (!config || !presetId || chatLaunchPresetId(config) !== presetId)
		return null;
	return config;
}

/**
 * The overlay's keys replace the env's, in any case on Windows. A credential
 * it sets, even to empty, replaces both base credentials, so a sandbox token
 * cannot win over it.
 */
export function withReplacedKeys(
	env: Record<string, string>,
	overlay: Record<string, string>,
	platform: NodeJS.Platform = process.platform,
): Record<string, string> {
	const replaced = new Set(
		Object.keys(overlay).map((key) => envName(key, platform)),
	);
	const kept = Object.fromEntries(
		Object.entries(env).filter(
			([key]) => !replaced.has(envName(key, platform)),
		),
	);
	const setsCredential = [...CREDENTIAL_KEYS].some((key) => replaced.has(key));
	return {
		...(setsCredential ? withoutCredentials(kept, platform) : kept),
		...overlay,
	};
}

/**
 * A chat agent is launched with the env a terminal would launch it with, so
 * the same CLI resolves the same tools and auth either way. `~/.paradev/bin`
 * leads PATH because a terminal picks that up from the shell bootstrap, which
 * a directly spawned agent never runs, and it is what puts the superset CLI
 * and the agent wrappers in reach. A chat opened with an agent config gets
 * that config's env on top, as its terminal would, so a "Claude (work)" chat
 * runs on the work account; a key set there is the user's own and stays.
 * The config's environment command runs last, so a secret it loads wins; if
 * it fails, the chat starts without it.
 */
export async function buildChatAgentEnv(options: {
	db: HostDb;
	cwd: string;
	workspaceId: string;
	projectId?: string;
	terminalId?: string;
	agentConfigId?: string;
	/** The CLI the chat runs (`claude`, `codex`, …); a config applies only to its own. */
	presetId?: string;
	/** Leave the config's environment command unrun, for a caller that only reads paths. */
	skipEnvCommand?: boolean;
	envCommandTimeoutMs?: number;
}): Promise<Record<string, string>> {
	await Promise.all([
		waitForTerminalBaseEnv(),
		waitForSandboxManagedEnv(),
		waitForAgentIntegrations(),
	]);
	const paths = workspacePaths(
		options.db,
		options.workspaceId,
		options.projectId,
	);
	const config = chatAgentConfig(
		options.db,
		options.agentConfigId,
		options.presetId,
	);
	const env = withAppPathDirs(
		withReplacedKeys(
			withoutAmbientKeys({
				...buildHostLaunchEnv({
					cwd: options.cwd,
					workspaceId: options.workspaceId,
					terminalId: options.terminalId,
					workspacePath: paths.workspacePath || options.cwd,
					rootPath: paths.rootPath,
				}),
				...resolveDefaultAccountTerminalEnv(options.db),
			}),
			config ? agentLaunchEnv(options.db, config) : {},
		),
	);
	if (!config?.envCommand || options.skipEnvCommand) return env;
	const loaded = await runEnvCommand({
		command: config.envCommand,
		cwd: options.cwd,
		env,
		timeoutMs: options.envCommandTimeoutMs,
	});
	if (!loaded.ok) {
		console.warn(
			`[chat-v3] environment command of agent "${config.label}" ${loaded.reason}; starting the chat without it`,
		);
		return env;
	}
	return withAppPathDirs(withReplacedKeys(env, loaded.env));
}
