import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
	type ExternalMcpServer,
	isServerSatisfiedExternally,
	type PluginMcpServerConfig,
} from "@superset/shared/plugins";
import {
	type AST,
	getStaticTOMLValue,
	parseTOML,
	traverseNodes,
} from "toml-eslint-parser";
import { writeFileIfChanged } from "./agent-wrappers-common";
import {
	envForHome,
	resolveAmbientClaudeStatePath,
	resolveAmbientCodexHome,
} from "./ambient-config-dirs";
import { resolveAppHomeDir } from "./paths";

/**
 * Materializes the MCP servers of installed Superset plugins into agent
 * configs, and reaps them on uninstall. Targets: Claude Code (`~/.claude.json`,
 * or `$CLAUDE_CONFIG_DIR/.claude.json`), Codex (`$CODEX_HOME/config.toml`,
 * default `~/.codex`), and pdev (`~/.paradev/agent/mcp.json`).
 *
 * Ownership models differ per dialect because an MCP entry has no natural
 * fingerprint (unlike hooks, recognized by their notify-script path):
 *
 * - Claude's `mcpServers` is a name→object map inside a user-owned file, so a
 *   sidecar ledger (`~/.paradev/plugins/mcp-ledger.json`) records which keys
 *   we wrote and a hash of each value. Reap removes only keys whose current
 *   value still matches what we wrote; a user-edited entry transfers to the
 *   user. A pre-existing key we never wrote is never touched.
 * - Codex can move or drop the markers when it rewrites config.toml.
 *   Track the parsed server values so formatting changes do not transfer
 *   ownership, but a replacement under the same name does.
 *
 * Like every writer here: an unparseable existing file is never clobbered,
 * and removal never creates files.
 */

export interface SyncManagedMcpServersOptions {
	/** Override for tests. */
	homeDir?: string;
	/** Override for tests; production resolves ~/.paradev. */
	supersetHomeDir?: string;
	pdevAgentDir?: string;
	env?: NodeJS.ProcessEnv;
}

export function getClaudeMcpConfigPath(
	options: SyncManagedMcpServersOptions = {},
): string {
	return resolveAmbientClaudeStatePath(
		options.homeDir ?? os.homedir(),
		envForHome(options),
	);
}

export function getCodexMcpConfigPath(
	options: SyncManagedMcpServersOptions = {},
): string {
	return path.join(
		resolveAmbientCodexHome(
			options.homeDir ?? os.homedir(),
			envForHome(options),
		),
		"config.toml",
	);
}

export function getPdevMcpConfigPath(
	options: SyncManagedMcpServersOptions = {},
): string {
	const homeDir = options.homeDir ?? os.homedir();
	const override =
		options.pdevAgentDir || envForHome(options).PDEV_CODING_AGENT_DIR;
	const agentDir = override || path.join(homeDir, ".paradev", "agent");
	const expanded =
		agentDir === "~"
			? homeDir
			: agentDir.startsWith("~/") ||
					(process.platform === "win32" && agentDir.startsWith("~\\"))
				? path.join(homeDir, agentDir.slice(2))
				: agentDir;
	return path.resolve(expanded, "mcp.json");
}

interface McpLedger {
	version: 1;
	/** absolute config path → (server name → hash of the value we wrote) */
	files: Record<string, Record<string, string>>;
}

function getLedgerPath(supersetHomeDir: string): string {
	return path.join(supersetHomeDir, "plugins", "mcp-ledger.json");
}

function readLedger(supersetHomeDir: string): McpLedger {
	const ledgerPath = getLedgerPath(supersetHomeDir);
	if (!fs.existsSync(ledgerPath)) return { version: 1, files: {} };
	try {
		const parsed = JSON.parse(fs.readFileSync(ledgerPath, "utf-8"));
		if (
			typeof parsed === "object" &&
			parsed !== null &&
			typeof parsed.files === "object" &&
			parsed.files !== null
		) {
			return { version: 1, files: parsed.files };
		}
	} catch {
		// Fall through to a fresh ledger: worst case we stop reaping entries an
		// older ledger tracked, which errs on the never-delete side.
	}
	return { version: 1, files: {} };
}

function writeLedger(supersetHomeDir: string, ledger: McpLedger): void {
	const ledgerPath = getLedgerPath(supersetHomeDir);
	fs.mkdirSync(path.dirname(ledgerPath), { recursive: true });
	writeFileIfChanged(ledgerPath, JSON.stringify(ledger, null, 2), 0o600);
}

/** Stable across key order so a JSON round-trip doesn't fake an edit. */
export function hashMcpServerValue(value: unknown): string {
	const canonical = JSON.stringify(sortKeysDeep(value));
	return crypto.createHash("sha256").update(canonical).digest("hex");
}

function sortKeysDeep(value: unknown): unknown {
	if (Array.isArray(value)) return value.map(sortKeysDeep);
	if (typeof value === "object" && value !== null) {
		return Object.fromEntries(
			Object.entries(value)
				.sort(([a], [b]) => a.localeCompare(b))
				.map(([key, inner]) => [key, sortKeysDeep(inner)]),
		);
	}
	return value;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Claude and pdev accept explicit stdio transport types. */
export function toJsonMcpServerValue(
	config: PluginMcpServerConfig,
): Record<string, unknown> {
	if ("url" in config) {
		return {
			type: config.type,
			url: config.url,
			...(config.headers ? { headers: config.headers } : {}),
			...(config.headersHelper ? { headersHelper: config.headersHelper } : {}),
		};
	}
	return {
		type: "stdio",
		command: config.command,
		...(config.args ? { args: [...config.args] } : {}),
		...(config.env ? { env: config.env } : {}),
	};
}

/**
 * Merges desired entries under ledger ownership without reformatting a
 * converged config.
 */
function syncJsonMcpServers(
	desired: Record<string, PluginMcpServerConfig>,
	filePath: string,
	agent: string,
	ledger: McpLedger,
) {
	const tracked = ledger.files[filePath] ?? {};

	let rawAtRead: string | null = null;
	let root: Record<string, unknown>;
	if (fs.existsSync(filePath)) {
		try {
			rawAtRead = fs.readFileSync(filePath, "utf-8");
			const parsed = JSON.parse(rawAtRead);
			if (!isPlainObject(parsed)) {
				console.warn(
					`[agent-setup] Expected ${filePath} to contain a JSON object; skipping ${agent} MCP sync`,
				);
				return;
			}
			root = parsed;
		} catch (error) {
			console.warn(
				`[agent-setup] Could not parse existing ${filePath}; skipping ${agent} MCP sync:`,
				error,
			);
			return;
		}
	} else {
		if (Object.keys(desired).length === 0) {
			delete ledger.files[filePath];
			return;
		}
		root = {};
	}

	const hadContainer = "mcpServers" in root;
	const container = isPlainObject(root.mcpServers)
		? (root.mcpServers as Record<string, unknown>)
		: {};
	if (hadContainer && !isPlainObject(root.mcpServers)) {
		console.warn(
			`[agent-setup] ${filePath} has a non-object mcpServers; skipping ${agent} MCP sync`,
		);
		return;
	}

	let mutated = false;
	const nextTracked: Record<string, string> = {};

	// Reap entries we wrote that are no longer desired — unless the user
	// edited them since, in which case ownership transfers to the user.
	for (const [name, writtenHash] of Object.entries(tracked)) {
		if (name in desired) continue;
		const current = container[name];
		if (current !== undefined && hashMcpServerValue(current) === writtenHash) {
			delete container[name];
			mutated = true;
		}
	}

	for (const [name, config] of Object.entries(desired)) {
		const value = toJsonMcpServerValue(config);
		const valueHash = hashMcpServerValue(value);
		const current = container[name];

		if (current !== undefined && !(name in tracked)) {
			// The user defined this server themselves before we got here;
			// their entry wins and stays theirs.
			continue;
		}
		if (
			current !== undefined &&
			name in tracked &&
			hashMcpServerValue(current) !== tracked[name]
		) {
			// We wrote it once, the user edited it since: theirs now.
			continue;
		}
		if (current === undefined || hashMcpServerValue(current) !== valueHash) {
			container[name] = value;
			mutated = true;
		}
		nextTracked[name] = valueHash;
	}

	// Concurrency guard: Claude Code rewrites this file while it runs, and a
	// write landing between our read and our write would be clobbered wholesale
	// (the file holds far more than mcpServers). If the file changed since we
	// read it, skip this round — ledger untouched — and let the next sync
	// converge. A write inside the remaining read-check-rename window can still
	// lose, but the window is milliseconds instead of the whole merge.
	if (mutated) {
		try {
			const rawNow = fs.existsSync(filePath)
				? fs.readFileSync(filePath, "utf-8")
				: null;
			if (rawNow !== rawAtRead) {
				console.warn(
					`[agent-setup] ${filePath} changed during sync; skipping this round`,
				);
				return;
			}
		} catch {
			return;
		}
	}

	if (mutated) {
		if (Object.keys(container).length > 0 || hadContainer) {
			root.mcpServers = container;
		}
		fs.mkdirSync(path.dirname(filePath), { recursive: true });
		writeFileIfChanged(filePath, JSON.stringify(root, null, 2), 0o600);
		console.log(`[agent-setup] Updated ${agent} mcpServers`);
	}

	if (Object.keys(nextTracked).length === 0) {
		delete ledger.files[filePath];
	} else {
		ledger.files[filePath] = nextTracked;
	}
	return mutated;
}

export const CODEX_MARKER_START = "# >>> superset managed mcp servers >>>";
export const CODEX_MARKER_END = "# <<< superset managed mcp servers <<<";

function tomlString(value: string): string {
	return JSON.stringify(value);
}

function tomlKey(key: string) {
	return /^[A-Za-z0-9_-]+$/.test(key) ? key : tomlString(key);
}

function codexServerTable(name: string, config: PluginMcpServerConfig): string {
	const lines = [`[mcp_servers.${tomlKey(name)}]`];
	if ("url" in config) {
		lines.push(`url = ${tomlString(config.url)}`);
		if (config.headers && Object.keys(config.headers).length > 0) {
			// Codex's key for static request headers is `http_headers`.
			const pairs = Object.entries(config.headers)
				.map(([key, val]) => `${tomlString(key)} = ${tomlString(val)}`)
				.join(", ");
			lines.push(`http_headers = { ${pairs} }`);
		}
		// Codex's spelling of Claude's `headersHelper`. Same contract: a command
		// printing a JSON object of headers, re-run when the server rejects.
		if (config.headersHelper) {
			lines.push(`http_headers_helper = ${tomlString(config.headersHelper)}`);
		}
	} else {
		lines.push(`command = ${tomlString(config.command)}`);
		if (config.args && config.args.length > 0) {
			lines.push(
				`args = [${config.args.map((arg) => tomlString(arg)).join(", ")}]`,
			);
		}
		if (config.env && Object.keys(config.env).length > 0) {
			const pairs = Object.entries(config.env)
				.map(([key, val]) => `${tomlKey(key)} = ${tomlString(val)}`)
				.join(", ");
			lines.push(`env = { ${pairs} }`);
		}
	}
	return lines.join("\n");
}

const CODEX_COMMENT = "# Managed by Paradev — do not edit inside this block.";
const LEGACY_COMMENTS = new Set(
	["Paradev", "Superset"].flatMap((brand) => [
		`# Managed by ${brand} — do not edit inside this block. Entries`,
		`# converge on the plugins installed in the ${brand} desktop app.`,
	]),
);

// This copy commits with the TOML even if the ledger write fails.
const CODEX_HASHES = `${CODEX_COMMENT} sha256:`;

function readCodexHashes(value: string) {
	try {
		const saved: unknown = JSON.parse(value);
		if (!isPlainObject(saved) || JSON.stringify(saved) !== value) return;
		const hashes = new Map<string, string>();
		for (const [name, hash] of Object.entries(saved)) {
			if (typeof hash !== "string" || !/^[0-9a-f]{64}$/.test(hash)) return;
			hashes.set(name, hash);
		}
		return hashes;
	} catch {
		return;
	}
}

function parseCodexConfig(text: string) {
	const ast = parseTOML(text, { tomlVersion: "1.1" });
	// The parser's static evaluator assigns dotted keys to ordinary JS objects.
	traverseNodes(ast, {
		enterNode(node) {
			if (
				node.type === "TOMLKey" &&
				getStaticTOMLValue(node).includes("__proto__")
			) {
				throw new Error("Unsupported Codex config key");
			}
		},
		leaveNode() {},
	});
	const servers = getStaticTOMLValue(ast).mcp_servers;
	return {
		ast,
		servers: new Map<string, unknown>(
			Object.entries(isPlainObject(servers) ? servers : {}),
		),
	};
}

function inspectCodexConfig(
	text: string,
	tracked: Record<string, string> | undefined,
) {
	const { ast, servers } = parseCodexConfig(text);
	const lines = text.split("\n");
	const remove = new Set<number>();
	const fences: {
		start: number;
		end: number;
		nextLegacy: number;
		hashes?: Map<string, string>;
	}[] = [];
	let start = 0;
	let orphanHeader = 0;
	let hashes: Map<string, string> | undefined;
	for (const comment of ast.comments) {
		const line = comment.loc.start.line;
		const value = lines[line - 1]?.trim();
		if (!value) continue;
		if (value === CODEX_MARKER_START) {
			start = line;
			orphanHeader = 0;
			hashes = undefined;
		} else if (value === CODEX_MARKER_END) {
			if (start) {
				// Older writers used consecutive tables. Codex separates an
				// appended user server with a blank line.
				let first = start + 1;
				while (first < line && remove.has(first)) first++;
				const legacy = LEGACY_COMMENTS.has(lines[start]?.trim() ?? "");
				while (legacy && lines[first - 1]?.trim() === "") remove.add(first++);
				fences.push({
					start,
					end: line,
					nextLegacy: legacy ? first : 0,
					hashes,
				});
			} else if (orphanHeader) {
				remove.add(orphanHeader);
			}
			start = 0;
		} else if (value.startsWith(CODEX_HASHES)) {
			const saved = readCodexHashes(value.slice(CODEX_HASHES.length));
			if (!saved) continue;
			if (start && line === start + 1) hashes = saved;
			else {
				if (!start) orphanHeader = line;
				continue;
			}
		} else if (value !== CODEX_COMMENT && !LEGACY_COMMENTS.has(value)) continue;
		remove.add(line);
	}

	const owned = new Map<string, string>();
	function removeOwnedServer(
		node: AST.TOMLTable | AST.TOMLKeyValue,
		name: string,
	) {
		const line = node.loc.start.line;
		const fence = fences.find((f) => f.start < line && line < f.end);
		if (fences.length && !fence) return;
		const hash = hashMcpServerValue(servers.get(name));
		const legacy = fence?.nextLegacy === line && node.type === "TOMLTable";
		if (legacy) fence.nextLegacy = node.loc.end.line + 1;
		const recorded = fence?.hashes?.get(name) ?? tracked?.[name];
		if (recorded !== hash && !(legacy && !recorded) && !owned.has(name)) return;
		owned.set(name, hash);
		if (node.type === "TOMLTable") remove.add(line);
		for (const entry of node.type === "TOMLTable" ? node.body : [node]) {
			for (let i = entry.loc.start.line; i <= entry.loc.end.line; i++)
				remove.add(i);
		}
		let after = node.loc.end.line + 1;
		while (lines[after - 1]?.trim() === "") remove.add(after++);
	}

	for (const node of ast.body[0].body) {
		const [root, name] = getStaticTOMLValue(node.key);
		if (root !== "mcp_servers") continue;
		if (name !== undefined) removeOwnedServer(node, name);
		else if (node.type === "TOMLTable") {
			for (const entry of node.body) {
				const [key] = getStaticTOMLValue(entry.key);
				if (key !== undefined) removeOwnedServer(entry, key);
			}
		}
	}
	const base = lines.filter((_, i) => !remove.has(i + 1)).join("\n");
	for (const name of owned.keys()) servers.delete(name);
	return { base, owned, external: servers };
}

function codexConfig(
	text: string,
	tracked: Record<string, string> | undefined,
) {
	try {
		return inspectCodexConfig(text, tracked);
	} catch (error) {
		// A user table followed by our duplicate is invalid as one document.
		// Recover only if both sections parse independently.
		const start = text.lastIndexOf(`\n${CODEX_MARKER_START}`) + 1;
		if (!start) throw error;
		const prefix = text.slice(0, start);
		const { servers } = parseCodexConfig(prefix);
		const block = inspectCodexConfig(text.slice(start), tracked);
		if (![...block.owned.keys()].some((name) => servers.has(name))) throw error;
		const base = prefix + block.base;
		parseCodexConfig(base);
		return {
			base,
			owned: block.owned,
			external: new Map([...servers, ...block.external]),
		};
	}
}

function readCodexText(filePath: string) {
	return fs.existsSync(filePath) ? fs.readFileSync(filePath, "utf-8") : "";
}

function readCodexMcpServers(
	options: SyncManagedMcpServersOptions,
	ledger: McpLedger,
) {
	const filePath = getCodexMcpConfigPath(options);
	try {
		const existing = readCodexText(filePath);
		return {
			filePath,
			existing,
			...codexConfig(existing, ledger.files[filePath]),
		};
	} catch {
		return null;
	}
}

function buildCodexBlock(
	desired: Record<string, PluginMcpServerConfig>,
	config: NonNullable<ReturnType<typeof readCodexMcpServers>>,
) {
	const entries = Object.entries(desired).filter(
		([name]) => !config.external.has(name),
	);
	const tables = entries
		.map(([name, value]) => codexServerTable(name, value))
		.join("\n");
	const { servers } = parseCodexConfig(tables);
	const hashes = Object.fromEntries(
		entries.map(([name]) => [name, hashMcpServerValue(servers.get(name))]),
	);
	const names = new Set([...Object.keys(hashes), ...config.owned.keys()]);
	const stale = [...names].filter(
		(name) => config.owned.get(name) !== hashes[name],
	);
	const block = tables
		? [
				CODEX_MARKER_START,
				CODEX_HASHES + JSON.stringify(hashes),
				tables,
				CODEX_MARKER_END,
			].join("\n")
		: "";
	return { stale, hashes, block, config };
}

function planCodexMcpServers(
	desired: Record<string, PluginMcpServerConfig>,
	config: ReturnType<typeof readCodexMcpServers>,
) {
	try {
		if (!config) throw new Error("Cannot read or parse Codex config.toml");
		return buildCodexBlock(desired, config);
	} catch (error) {
		return { error, stale: Object.keys(desired) };
	}
}

function syncCodexMcpServers(
	plan: ReturnType<typeof planCodexMcpServers>,
	ledger: McpLedger,
) {
	if ("error" in plan) throw plan.error;
	const { filePath, existing, base } = plan.config;
	const { block, hashes } = plan;
	let wrote = false;
	if (block || base !== existing) {
		const merged = [base.trimEnd(), block].filter(Boolean).join("\n\n");
		parseCodexConfig(merged);
		if (readCodexText(filePath) !== existing)
			throw new Error("Codex config.toml changed during sync");
		if (merged || fs.lstatSync(filePath).isSymbolicLink()) {
			fs.mkdirSync(path.dirname(filePath), { recursive: true });
			wrote = writeFileIfChanged(filePath, merged ? `${merged}\n` : "", 0o644);
		} else {
			fs.unlinkSync(filePath);
			wrote = true;
		}
	}
	if (block) ledger.files[filePath] = hashes;
	else delete ledger.files[filePath];
	return wrote;
}

/**
 * Server names the user configured in agent configs *outside* Superset:
 * `mcpServers` keys in Claude's `.claude.json` the ledger doesn't track, plus
 * `[mcp_servers.<name>]` tables in Codex's config.toml outside our managed
 * block. Read-only — lets the catalog mark such plugins "already set up"
 * instead of offering Install. Unreadable files contribute nothing.
 */
export function readExternallyConfiguredMcpServers(
	options: SyncManagedMcpServersOptions = {},
): ExternalMcpServer[] {
	const ledger = readLedger(options.supersetHomeDir ?? resolveAppHomeDir());
	return readExternal(options, ledger, readCodexMcpServers(options, ledger));
}

function readExternal(
	options: SyncManagedMcpServersOptions,
	ledger: McpLedger,
	codex: ReturnType<typeof readCodexMcpServers>,
): ExternalMcpServer[] {
	const homeDir = options.homeDir ?? os.homedir();
	const bySourceAndName = new Map<string, ExternalMcpServer>();

	const record = (name: string, config: unknown, source: string) => {
		const key = JSON.stringify([source, name]);
		if (bySourceAndName.has(key) || !isPlainObject(config)) return;
		bySourceAndName.set(key, {
			name,
			...(typeof config.url === "string" ? { url: config.url } : {}),
			...(typeof config.command === "string"
				? { command: config.command }
				: {}),
			...(Array.isArray(config.args)
				? {
						args: config.args.filter((a): a is string => typeof a === "string"),
					}
				: {}),
			source,
		});
	};

	// Claude: user scope (mcpServers keys the ledger doesn't track) plus every
	// project scope — `claude mcp add` defaults to project scope, so most
	// hand-added servers live under projects[*].mcpServers.
	const claudePath = getClaudeMcpConfigPath(options);
	const tracked = ledger.files[claudePath] ?? {};
	if (fs.existsSync(claudePath)) {
		try {
			const root = JSON.parse(fs.readFileSync(claudePath, "utf-8"));
			if (isPlainObject(root)) {
				if (isPlainObject(root.mcpServers)) {
					for (const [name, config] of Object.entries(root.mcpServers)) {
						if (!(name in tracked)) record(name, config, "Claude Code");
					}
				}
				if (isPlainObject(root.projects)) {
					for (const [projectPath, project] of Object.entries(root.projects)) {
						if (!isPlainObject(project)) continue;
						if (!isPlainObject(project.mcpServers)) continue;
						for (const [name, config] of Object.entries(project.mcpServers)) {
							record(
								name,
								config,
								`Claude Code (project: ${path.basename(projectPath)})`,
							);
						}
					}
				}
			}
		} catch {
			// Unparseable file: report nothing rather than guessing.
		}
	}

	const pdevPath = getPdevMcpConfigPath(options);
	try {
		const root = JSON.parse(fs.readFileSync(pdevPath, "utf-8"));
		if (isPlainObject(root) && isPlainObject(root.mcpServers)) {
			const pdevTracked = ledger.files[pdevPath] ?? {};
			for (const [name, config] of Object.entries(root.mcpServers)) {
				if (!(name in pdevTracked)) record(name, config, "pdev");
			}
		}
	} catch {}

	// Cursor's global config; tolerate the JSONC comments Cursor allows.
	const cursorPath = path.join(homeDir, ".cursor", "mcp.json");
	if (fs.existsSync(cursorPath)) {
		try {
			const raw = fs
				.readFileSync(cursorPath, "utf-8")
				.replace(/\/\*[\s\S]*?\*\//g, "")
				.replace(/^\s*\/\/.*$/gm, "");
			const root = JSON.parse(raw);
			if (isPlainObject(root) && isPlainObject(root.mcpServers)) {
				for (const [name, config] of Object.entries(root.mcpServers)) {
					record(name, config, "Cursor");
				}
			}
		} catch {
			// Best effort only.
		}
	}

	if (codex) {
		for (const [name, config] of codex.external) record(name, config, "Codex");
	}

	return [...bySourceAndName.values()].sort(
		(a, b) =>
			a.name.localeCompare(b.name) ||
			(a.source ?? "").localeCompare(b.source ?? ""),
	);
}

export function prepareMcpSync(
	desired: Record<string, PluginMcpServerConfig>,
	options: SyncManagedMcpServersOptions = {},
) {
	const ledger = readLedger(options.supersetHomeDir ?? resolveAppHomeDir());
	const codex = readCodexMcpServers(options, ledger);
	const external = readExternal(options, ledger, codex);
	const desiredForScope = (matches: (source: string) => boolean) => {
		const scoped = external.filter(
			(server) => server.source === undefined || matches(server.source),
		);
		return Object.fromEntries(
			Object.entries(desired).filter(
				([name, config]) => !isServerSatisfiedExternally(name, config, scoped),
			),
		);
	};

	const scoped = {
		claude: desiredForScope((source) => source === "Claude Code"),
		codex: desiredForScope((source) => source === "Codex"),
		pdev: Object.fromEntries(
			Object.entries(desiredForScope((source) => source === "pdev")).filter(
				([, config]) => !("url" in config && config.type === "sse"),
			),
		),
	};
	return {
		ledger,
		scoped,
		options,
		codexPlan: planCodexMcpServers(scoped.codex, codex),
	};
}

export function applyMcpSync(plan: ReturnType<typeof prepareMcpSync>) {
	const { ledger, scoped, options, codexPlan } = plan;
	const errors: unknown[] = [];
	function attempt(sync: () => unknown) {
		try {
			return { wrote: sync() === true };
		} catch (error) {
			errors.push(error);
			const message = error instanceof Error ? error.message : String(error);
			console.warn("[agent-setup] MCP sync incomplete", message);
			return { wrote: false, error: message };
		}
	}

	const claude = attempt(() =>
		syncJsonMcpServers(
			scoped.claude,
			getClaudeMcpConfigPath(options),
			"Claude",
			ledger,
		),
	);
	const pdev = attempt(() =>
		syncJsonMcpServers(
			scoped.pdev,
			getPdevMcpConfigPath(options),
			"pdev",
			ledger,
		),
	);
	const codex = attempt(() => syncCodexMcpServers(codexPlan, ledger));
	attempt(() =>
		writeLedger(options.supersetHomeDir ?? resolveAppHomeDir(), ledger),
	);
	return { claude, pdev, codex, errors };
}

/**
 * Converges every managed agent config on `desired` (server name → config).
 * Installing writes entries, uninstalling reaps them; call sites pass the
 * full desired set derived from installed plugins, never deltas.
 *
 * Servers the user already configured themselves satisfy the plugin — but
 * only for the agent they configured them in: a hand-written Codex table
 * must not suppress (or reap) the Claude entry, and vice versa. Each
 * writer's desired set is therefore filtered against externals from its own
 * scope only.
 */
export function syncManagedMcpServers(
	desired: Record<string, PluginMcpServerConfig>,
	options: SyncManagedMcpServersOptions = {},
): void {
	for (const [name, config] of Object.entries(desired)) {
		if ("url" in config && config.type === "sse") {
			console.warn(`[agent-setup] pdev does not support SSE server ${name}`);
		}
	}

	const { errors } = applyMcpSync(prepareMcpSync(desired, options));
	if (errors.length > 0) {
		const details = errors
			.map((error) => (error instanceof Error ? error.message : String(error)))
			.join("; ");
		throw new AggregateError(
			errors,
			`Failed to sync agent MCP configs: ${details}`,
		);
	}
}
