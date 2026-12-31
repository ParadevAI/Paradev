import { CODEX_IMAGE_ENDPOINT_ENV } from "@superset/agent-setup/codex-image-hook";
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

function withoutAmbientKeys(
	env: Record<string, string>,
): Record<string, string> {
	// In a sandbox these are the creator's sign-in, filled in by the firewall.
	if (process.env.SUPERSET_HOST_RUN_MODE === "sandbox") return env;
	const { ANTHROPIC_API_KEY, ANTHROPIC_AUTH_TOKEN, ...rest } = env;
	return rest;
}

/**
 * The agent config a chat runs under. Null for a config edited to run another
 * CLI since the chat started: its env and args belong to that CLI.
 */
export function chatAgentConfig(
	db: HostDb,
	agentConfigId: string | undefined,
	presetId: string | undefined,
): ResolvedHostAgentConfig | null {
	const config = agentConfigId
		? resolveHostAgentConfig(db, agentConfigId)
		: null;
	return config && presetId && chatLaunchPresetId(config) === presetId
		? config
		: null;
}

/** A key the config brings replaces both base keys, so a sandbox token cannot win over it. */
function withoutReplacedKeys(
	env: Record<string, string>,
	overlay: Record<string, string>,
): Record<string, string> {
	if (!overlay.ANTHROPIC_API_KEY && !overlay.ANTHROPIC_AUTH_TOKEN) return env;
	const { ANTHROPIC_API_KEY, ANTHROPIC_AUTH_TOKEN, ...rest } = env;
	return rest;
}

/**
 * Not SUPERSET_HOST_AGENT_HOOK_URL: the status hooks read that one, and a chat
 * reports its own status.
 */
function codexImageEndpoint(): Record<string, string> {
	const port = process.env.HOST_SERVICE_PORT || process.env.PORT;
	return port ? { [CODEX_IMAGE_ENDPOINT_ENV]: `http://127.0.0.1:${port}` } : {};
}

/**
 * A chat agent is launched with the env a terminal would launch it with, so
 * the same CLI resolves the same tools and auth either way. `~/.paradev/bin`
 * leads PATH because a terminal picks that up from the shell bootstrap, which
 * a directly spawned agent never runs, and it is what puts the superset CLI
 * and the agent wrappers in reach. A chat opened with an agent config gets
 * that config's env on top, as its terminal would, so a "Claude (work)" chat
 * runs on the work account; a key set there is the user's own and stays.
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
	const overlay = config ? agentLaunchEnv(options.db, config) : {};
	return withAppPathDirs({
		...withoutReplacedKeys(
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
			overlay,
		),
		...codexImageEndpoint(),
		...overlay,
	});
}
