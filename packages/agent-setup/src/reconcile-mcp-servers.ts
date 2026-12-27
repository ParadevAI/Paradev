import fs from "node:fs";
import type { PluginMcpServerConfig } from "@superset/shared/plugins";
import {
	applyMcpSync,
	getClaudeMcpConfigPath,
	getPdevMcpConfigPath,
	hashMcpServerValue,
	prepareMcpSync,
	type SyncManagedMcpServersOptions,
	toJsonMcpServerValue,
} from "./managed-mcp-servers";

export interface McpReconcileReport {
	agent: "claude" | "codex" | "pdev";
	/** Entries we own that the config does not carry, or carries with another value. */
	stale: string[];
	wrote: boolean;
	error?: string;
}

/** Which agents materialize plugin MCP entries. Skills reach every agent; this does not. */
const AGENTS = ["claude", "codex", "pdev"] as const;

function jsonMcpServersStale(
	desired: Record<string, PluginMcpServerConfig>,
	filePath: string,
	tracked: Record<string, string> = {},
): string[] {
	let current: Record<string, unknown> = {};
	try {
		const root = JSON.parse(fs.readFileSync(filePath, "utf-8"));
		if (root && typeof root === "object" && !Array.isArray(root)) {
			const servers = (root as { mcpServers?: unknown }).mcpServers;
			if (servers && typeof servers === "object")
				current = servers as Record<string, unknown>;
		}
	} catch {
		// No file, or unreadable: everything we want is missing.
	}
	const wrong = Object.entries(desired)
		.filter(([name, config]) => {
			if (!(name in current)) return true;
			// Only ours is ours to correct. A value we did not write belongs to the
			// user, and the sync leaves it alone — so it is not stale, it is theirs.
			const ours = tracked[name];
			if (ours === undefined) return false;
			return (
				hashMcpServerValue(current[name]) !==
				hashMcpServerValue(toJsonMcpServerValue(config))
			);
		})
		.map(([name]) => name);
	// An entry we wrote that the desired set no longer names has to come out,
	// or a plugin uninstalled on the account keeps its server for good.
	const removed = Object.keys(tracked).filter(
		(name) => !(name in desired) && name in current,
	);
	return [...wrong, ...removed];
}

/**
 * Checks the supported agents' MCP configs against the desired set and writes
 * only when something is actually missing or changed.
 *
 * Writing on install alone is not enough: an install can be declined (a
 * same-named server configured elsewhere), the file can be edited afterwards,
 * and installs from the web, the CLI or a cloud box never reach the desktop
 * process that writes config at all. Running this before a session starts makes
 * the config converge wherever the install happened.
 */
export function reconcileMcpServers(
	desired: Record<string, PluginMcpServerConfig>,
	options: SyncManagedMcpServersOptions = {},
): McpReconcileReport[] {
	const plan = prepareMcpSync(desired, options);
	const { scoped, ledger } = plan;
	const claudePath = getClaudeMcpConfigPath(options);
	const pdevPath = getPdevMcpConfigPath(options);

	const stale: Record<(typeof AGENTS)[number], string[]> = {
		claude: jsonMcpServersStale(
			scoped.claude,
			claudePath,
			ledger.files[claudePath],
		),
		codex: plan.codexPlan.stale,
		pdev: jsonMcpServersStale(scoped.pdev, pdevPath, ledger.files[pdevPath]),
	};
	const needsWrite =
		"error" in plan.codexPlan ||
		AGENTS.some((agent) => stale[agent].length > 0);
	const result = needsWrite ? applyMcpSync(plan) : null;
	return AGENTS.map((agent) => ({
		agent,
		stale: stale[agent],
		...(result?.[agent] ?? { wrote: false }),
	}));
}
