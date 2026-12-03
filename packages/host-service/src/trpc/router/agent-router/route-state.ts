import { mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { resolveAppHomeDir } from "@superset/agent-setup/paths";
import type { RouterAccount } from "./types";

export const ROUTED_AGENTS = ["claude", "codex"] as const;
export type RoutedAgent = (typeof ROUTED_AGENTS)[number];

export function routeStatePath(
	agent: RoutedAgent,
	home = resolveAppHomeDir(),
): string {
	return join(home, "state", `agent-router-${agent}`);
}

/** Router first: an agent goes through the router while the person has an account there that can still sign in. */
export function routedAgents(accounts: RouterAccount[]): Set<RoutedAgent> {
	const routed = new Set<RoutedAgent>();
	for (const account of accounts) {
		if (account.status === "expired" || account.status === "revoked") continue;
		if (account.agent === "claude" || account.agent === "codex")
			routed.add(account.agent);
	}
	return routed;
}

/**
 * Publishes, per agent, the router URL the agent wrappers read on every launch.
 * Empty = no router account, so the wrapper keeps the local profile.
 */
export function syncRouteState(
	accounts: RouterAccount[],
	routerUrl: string,
	home = resolveAppHomeDir(),
): void {
	const routed = routedAgents(accounts);
	mkdirSync(join(home, "state"), { recursive: true });
	for (const agent of ROUTED_AGENTS) {
		const target = routeStatePath(agent, home);
		const temporary = `${target}.${process.pid}.tmp`;
		try {
			writeFileSync(temporary, routed.has(agent) ? routerUrl : "");
			renameSync(temporary, target);
		} catch (error) {
			rmSync(temporary, { force: true });
			throw error;
		}
	}
}
