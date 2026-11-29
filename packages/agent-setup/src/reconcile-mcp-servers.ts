import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { PluginMcpServerConfig } from "@superset/shared/plugins";
import {
	CODEX_MARKER_END,
	CODEX_MARKER_START,
	codexServerHeader,
	getDesiredMcpServersByAgent,
	getPdevMcpConfigPath,
	hashMcpServerValue,
	type SyncManagedMcpServersOptions,
	syncManagedMcpServers,
	toJsonMcpServerValue,
	tomlTables,
} from "./managed-mcp-servers";
import { resolveAppHomeDir } from "./paths";

export interface McpReconcileReport {
	agent: "claude" | "codex" | "pdev";
	/** Entries we own that the config does not carry, or carries with another value. */
	stale: string[];
	wrote: boolean;
}

/** Which agents materialize plugin MCP entries. Skills reach every agent; this does not. */
const AGENTS = ["claude", "codex", "pdev"] as const;

function jsonMcpServersStale(
	desired: Record<string, PluginMcpServerConfig>,
	filePath: string,
	supersetHomeDir: string,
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
	let tracked: Record<string, string> = {};
	try {
		const ledger = JSON.parse(
			fs.readFileSync(
				path.join(supersetHomeDir, "plugins", "mcp-ledger.json"),
				"utf-8",
			),
		);
		tracked = ledger?.files?.[filePath] ?? {};
	} catch {
		// No ledger: we have written nothing, so every desired entry is stale.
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

function codexStale(
	desired: Record<string, PluginMcpServerConfig>,
	homeDir: string,
): string[] {
	let text = "";
	try {
		text = fs.readFileSync(
			path.join(homeDir, ".codex", "config.toml"),
			"utf-8",
		);
	} catch {
		// Absent: every desired entry is missing.
	}
	const serversIn = (content: string) =>
		tomlTables(content).flatMap(({ header }) => {
			const server = codexServerHeader(header);
			return server ? [server] : [];
		});
	// The writer leaves a server alone when any header names it, sub-tables included.
	const tables = new Set(serversIn(text).map((server) => server.name));
	const missing = Object.keys(desired).filter((name) => !tables.has(name));
	// Same as Claude's removals, read off the managed block rather than a
	// ledger: what is fenced is what we wrote.
	const start = text.indexOf(CODEX_MARKER_START);
	const end = text.indexOf(CODEX_MARKER_END);
	// The writer emits one table per server, so a fenced sub-table is legacy.
	const managed =
		start === -1 || end === -1
			? []
			: serversIn(text.slice(start, end)).flatMap((header) =>
					header.subTable
						? `${header.name}.*`
						: header.name in desired
							? []
							: header.name,
				);
	return [...missing, ...new Set(managed)];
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
	const homeDir = options.homeDir ?? os.homedir();
	const supersetHomeDir = options.supersetHomeDir ?? resolveAppHomeDir();
	const scoped = getDesiredMcpServersByAgent(desired, options);

	const stale: Record<(typeof AGENTS)[number], string[]> = {
		claude: jsonMcpServersStale(
			scoped.claude,
			path.join(homeDir, ".claude.json"),
			supersetHomeDir,
		),
		codex: codexStale(scoped.codex, homeDir),
		pdev: jsonMcpServersStale(
			scoped.pdev,
			getPdevMcpConfigPath(options),
			supersetHomeDir,
		),
	};
	const needsWrite = AGENTS.some((agent) => stale[agent].length > 0);

	// Reaping uses the full desired set across all agent configs.
	if (needsWrite) syncManagedMcpServers(desired, options);

	return AGENTS.map((agent) => ({
		agent,
		stale: stale[agent],
		wrote: needsWrite && stale[agent].length > 0,
	}));
}
