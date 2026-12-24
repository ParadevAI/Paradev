import { join } from "node:path";
import {
	getBinDir,
	hasProviderOverride,
	resolveAppHomeDir,
} from "@superset/agent-setup";
import { isExecutableFile } from "@superset/agent-setup/agent-binary";
import type { LiveSession } from "@superset/chat-runtime";
import type { HostDb } from "../db";
import {
	isAgentRouted,
	localDefaultAgents,
} from "../trpc/router/agent-router/route-state";
import type { LaunchTarget } from "../trpc/router/usage/account-order";
import { ambientClaudeConfigDir } from "../trpc/router/usage/default-account";

type Agent = "claude" | "codex";
export type ChatTarget = LaunchTarget & { accountId?: string };
const launches = new WeakMap<LiveSession, Promise<ChatTarget>>();
const pending = new WeakMap<HostDb, Map<string, string>>();

export async function withChatAccount<T>(
	db: HostDb,
	sessionId: string,
	key: string,
	start: () => Promise<T>,
) {
	const targets = pending.get(db) ?? new Map<string, string>();
	pending.set(db, targets);
	targets.set(sessionId, key);
	try {
		return await start();
	} finally {
		if (targets.get(sessionId) === key) targets.delete(sessionId);
	}
}

export function canRouteChat(
	agent: Agent,
	env: NodeJS.ProcessEnv,
	org: string,
	command: string,
) {
	return (
		env.SUPERSET_ORGANIZATION_ID === org &&
		env.SUPERSET_HOME_DIR === resolveAppHomeDir() &&
		command === join(getBinDir(), agent) &&
		isExecutableFile(command) &&
		(!!env.SUPERSET_SANDBOX_WORKSPACE_ID ||
			isExecutableFile(join(getBinDir(), "superset")))
	);
}

export async function recordChatLaunch(
	db: HostDb,
	session: LiveSession,
	agent: Agent,
	env: NodeJS.ProcessEnv,
	command: string,
	org: string,
) {
	const key = pending.get(db)?.get(session.sessionId);
	delete env.SUPERSET_CHAT_ACCOUNT;
	const canRoute = canRouteChat(agent, env, org, command);
	if (key) {
		if (key.startsWith("router:")) {
			if (!canRoute) throw new Error("The agent router is unavailable.");
			env.SUPERSET_CHAT_ACCOUNT = key;
		} else {
			const profile = key.slice("local:".length);
			env.SUPERSET_CHAT_ACCOUNT = "local";
			if (agent === "codex") {
				env.CODEX_HOME = profile || env.SUPERSET_AMBIENT_CODEX_HOME;
				env.SUPERSET_DEFAULT_CODEX_HOME = env.CODEX_HOME;
			} else {
				const ambient = ambientClaudeConfigDir(env);
				if (profile || ambient) env.CLAUDE_CONFIG_DIR = profile || ambient;
				else delete env.CLAUDE_CONFIG_DIR;
				if (profile) env.SUPERSET_DEFAULT_CLAUDE_CONFIG_DIR = profile;
				else delete env.SUPERSET_DEFAULT_CLAUDE_CONFIG_DIR;
			}
		}
	}
	const selection =
		agent === "codex"
			? env.CODEX_HOME === env.SUPERSET_AMBIENT_CODEX_HOME
				? null
				: env.CODEX_HOME
			: env.SUPERSET_DEFAULT_CLAUDE_CONFIG_DIR;
	const local: ChatTarget = { kind: "local", selection: selection || null };
	const target = async (): Promise<ChatTarget> => {
		if (key?.startsWith("local:")) return local;
		if (
			!canRoute ||
			(!key && localDefaultAgents().includes(agent)) ||
			!(await isAgentRouted(agent, org)) ||
			(await hasProviderOverride(agent, env, session.cwd ?? ""))
		)
			return local;
		return { kind: "router", accountId: key?.slice("router:".length) };
	};
	const result = target();
	launches.set(session, result);
	if (
		key &&
		(await result).kind === "local" &&
		(key.startsWith("router:") ||
			(await hasProviderOverride(agent, env, session.cwd ?? "")))
	)
		throw new Error(
			"The agent configuration changed during account selection.",
		);
}

export function chatLaunchTarget(session: LiveSession) {
	return launches.get(session);
}
