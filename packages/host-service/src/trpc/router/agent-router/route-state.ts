import { randomUUID } from "node:crypto";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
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
export async function syncRouteState(
	accounts: RouterAccount[],
	routerUrl: string,
	home = resolveAppHomeDir(),
): Promise<void> {
	const routed = routedAgents(accounts);
	await mkdir(join(home, "state"), { recursive: true });
	for (const agent of ROUTED_AGENTS) {
		const target = routeStatePath(agent, home);
		const temporary = `${target}.${randomUUID()}.tmp`;
		try {
			await writeFile(temporary, routed.has(agent) ? routerUrl : "");
			await rename(temporary, target);
		} catch (error) {
			await rm(temporary, { force: true });
			throw error;
		}
	}
}
