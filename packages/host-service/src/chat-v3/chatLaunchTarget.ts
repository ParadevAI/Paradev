import type { LiveSession } from "@superset/chat-runtime";
import {
	isAgentRouted,
	localDefaultAgents,
} from "../trpc/router/agent-router/route-state";
import type { LaunchTarget } from "../trpc/router/usage/account-order";

// The terminal binding can move to another chat. Relaunch replaces the live session.
const launches = new WeakMap<LiveSession, Promise<LaunchTarget>>();

export function recordChatLaunch(
	session: LiveSession,
	agent: "claude" | "codex",
	env: NodeJS.ProcessEnv,
) {
	const selection =
		agent === "codex"
			? env.CODEX_HOME === env.SUPERSET_AMBIENT_CODEX_HOME
				? null
				: env.CODEX_HOME
			: env.SUPERSET_DEFAULT_CLAUDE_CONFIG_DIR;
	const local: LaunchTarget = { kind: "local", selection: selection || null };
	const org = env.SUPERSET_ORGANIZATION_ID;
	launches.set(
		session,
		org && !localDefaultAgents().includes(agent)
			? isAgentRouted(agent, org).then((routed) =>
					routed ? { kind: "router" } : local,
				)
			: Promise.resolve(local),
	);
}

export function chatLaunchTarget(session: LiveSession) {
	return launches.get(session);
}
