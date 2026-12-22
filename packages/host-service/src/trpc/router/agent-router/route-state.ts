import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { resolveAppHomeDir } from "@superset/agent-setup/paths";
import type { RouterAccount } from "./types";

const ROUTED_AGENTS = ["claude", "codex", "agy"] as const;
type RoutedAgent = (typeof ROUTED_AGENTS)[number];

/** Accounts belong to an organization, and each organization has its own host on this machine. */
export function routeStatePath(
	agent: RoutedAgent,
	organizationId: string,
	home = resolveAppHomeDir(),
): string {
	return join(home, "state", `agent-router-${agent}-${organizationId}`);
}

/** Exists while the person's default for the agent is a login on this machine. */
function localDefaultPath(agent: RoutedAgent, home: string): string {
	return join(home, "state", `agent-local-default-${agent}`);
}

function routedAgents(accounts: RouterAccount[]): Set<RoutedAgent> {
	const routed = new Set<RoutedAgent>();
	for (const account of accounts) {
		if (account.status === "expired" || account.status === "revoked") continue;
		if (account.agent !== "pdev") routed.add(account.agent);
	}
	return routed;
}

/** Publishes, per agent, the router URL the agent wrappers read on every launch. */
export async function syncRouteState(
	accounts: RouterAccount[],
	routerUrl: string,
	organizationId: string,
	home = resolveAppHomeDir(),
): Promise<void> {
	const routed = routedAgents(accounts);
	await mkdir(join(home, "state"), { recursive: true });
	for (const agent of ROUTED_AGENTS) {
		const target = routeStatePath(agent, organizationId, home);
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

export function localDefaultAgents(home = resolveAppHomeDir()): RoutedAgent[] {
	return ROUTED_AGENTS.filter((agent) =>
		existsSync(localDefaultPath(agent, home)),
	);
}

export async function isAgentRouted(
	agent: RoutedAgent,
	organizationId: string,
	home = resolveAppHomeDir(),
): Promise<boolean> {
	const url = await readFile(
		routeStatePath(agent, organizationId, home),
		"utf8",
	).catch(() => "");
	return url !== "";
}

/** Without a router account the local login is used anyway, so nothing is recorded. */
export async function makeLocalDefault(
	agent: RoutedAgent,
	organizationId: string,
	home = resolveAppHomeDir(),
): Promise<void> {
	const url = await readFile(
		routeStatePath(agent, organizationId, home),
		"utf8",
	).catch(() => "");
	if (url) await writeFile(localDefaultPath(agent, home), "");
}

export async function clearLocalDefault(
	agent: RoutedAgent,
	home = resolveAppHomeDir(),
): Promise<void> {
	await rm(localDefaultPath(agent, home), { force: true });
}
