import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
	type ExternalMcpServer,
	isServerSatisfiedExternally,
	type PluginMcpServerConfig,
} from "@superset/shared/plugins";
import { writeFileIfChanged } from "./agent-wrappers-common";
import {
	envForHome,
	resolveAmbientClaudeStatePath,
	resolveAmbientCodexHome,
} from "./ambient-config-dirs";
import {
	ensureManagedTomlBlock,
	type ManagedTomlBlockSpec,
	removeManagedTomlBlock,
} from "./managed-toml-block";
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
 * - Codex's TOML gets a marker-delimited block (managed-toml-block engine),
 *   which carries its own ownership. Servers the user already defines outside
 *   the block are skipped — a duplicate `[mcp_servers.<name>]` table would be
 *   invalid TOML and break Codex outright.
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
): void {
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
}

export const CODEX_MARKER_START = "# >>> superset managed mcp servers >>>";
export const CODEX_MARKER_END = "# <<< superset managed mcp servers <<<";
const CODEX_BLOCK_COMMENT = [
	"# Managed by Paradev — do not edit inside this block. Entries",
	"# converge on the plugins installed in the Paradev desktop app.",
];
const CODEX_BLOCK_LINES = new Set([
	CODEX_MARKER_START,
	...CODEX_BLOCK_COMMENT,
	CODEX_MARKER_END,
]);

/**
 * The server a `[mcp_servers.<key>]` or `[mcp_servers.<key>.<sub>]` header
 * names. TOML allows spaces around the dots and brackets.
 */
function codexServerHeader(
	line: string,
): { name: string; subTable: boolean } | undefined {
	const match = line.match(
		/^\s*\[\s*(?:mcp_servers|"mcp_servers"|'mcp_servers')\s*\.\s*(?:"([^"\\]*)"|'([^']*)'|([A-Za-z0-9_-]+))\s*([\].])/,
	);
	const name = match?.[1] ?? match?.[2] ?? match?.[3];
	return name === undefined
		? undefined
		: { name, subTable: match?.[4] === "." };
}

function isTomlHeader(line: string): boolean {
	return /^\s*\[/.test(line);
}

/** Servers inside the marker block; without an end marker, up to the first other table. */
/** Offsets of the marker lines outside TOML strings; -1 when one is missing. */
function codexMarkers(content: string): {
	start: number;
	endLine: number;
	end: number;
} {
	let start = -1;
	let offset = 0;
	let openQuote: string | null = null;
	for (const line of content.split("\n")) {
		if (openQuote === null) {
			const marker = line.trim();
			if (start === -1 && marker === CODEX_MARKER_START) start = offset;
			else if (start !== -1 && marker === CODEX_MARKER_END) {
				return { start, endLine: offset, end: offset + line.length };
			}
		}
		openQuote = openQuoteAfter(line, openQuote);
		offset += line.length + 1;
	}
	return { start, endLine: -1, end: -1 };
}

function fencedCodexServers(content: string): Set<string> {
	const names = new Set<string>();
	const { start, endLine } = codexMarkers(content);
	if (start === -1) return names;
	const block = content.slice(start, endLine === -1 ? undefined : endLine);
	for (const { header } of tomlTables(block)) {
		const name = codexServerHeader(header)?.name;
		if (name !== undefined) names.add(name);
		else if (endLine === -1) break;
	}
	return names;
}

function codexFence(content: string): { start: number; end: number } | null {
	const { start, end } = codexMarkers(content);
	return end === -1 ? null : { start, end };
}

/**
 * The Codex servers Paradev wrote: those inside the markers while both are in
 * place. Codex drops the start marker when it rewrites the servers, and then
 * the ledger names them.
 */
function ownedCodexServers(
	content: string,
	tracked: Record<string, string> | undefined,
): Set<string> {
	return codexFence(content) || !tracked
		? fencedCodexServers(content)
		: new Set(Object.keys(tracked));
}

export function readOwnedCodexServers(
	content: string,
	options: SyncManagedMcpServersOptions = {},
): Set<string> {
	const supersetHomeDir = options.supersetHomeDir ?? resolveAppHomeDir();
	return ownedCodexServers(
		content,
		readLedger(supersetHomeDir).files[getCodexMcpConfigPath(options)],
	);
}

/** The multi-line string open after a TOML line, given the one open before it. */
function openQuoteAfter(line: string, open: string | null): string | null {
	let quote = open;
	for (let index = 0; index < line.length; index++) {
		if (quote !== null) {
			if (quote === '"""' && line[index] === "\\") index++;
			else if (line.startsWith(quote, index)) {
				// Up to two more quotes before the closing three belong to the string.
				let end = index + 3;
				while (end < index + 5 && line[end] === quote[0]) end++;
				quote = null;
				index = end - 1;
			}
			continue;
		}
		const char = line[index];
		if (char === "#") break;
		const triple = line.slice(index, index + 3);
		if (triple === '"""' || triple === "'''") {
			quote = triple;
			index += 2;
		} else if (char === '"' || char === "'") {
			for (index++; index < line.length && line[index] !== char; index++) {
				if (char === '"' && line[index] === "\\") index++;
			}
		}
	}
	return quote;
}

/** The tables of a TOML file; a header-like line inside a multi-line string is not one. */
function tomlTables(content: string): { header: string; body: string }[] {
	const tables: { header: string; lines: string[] }[] = [];
	let openQuote: string | null = null;
	for (const line of content.split("\n")) {
		if (openQuote === null && isTomlHeader(line)) {
			tables.push({ header: line, lines: [] });
		} else {
			tables.at(-1)?.lines.push(line);
		}
		openQuote = openQuoteAfter(line, openQuote);
	}
	return tables.map(({ header, lines }) => ({
		header,
		body: lines.join("\n"),
	}));
}

function dropCodexTables(content: string, owned: ReadonlySet<string>): string {
	let dropping = false;
	// A line inside a multi-line string is never a table header.
	let openQuote: string | null = null;
	return content
		.split("\n")
		.filter((line) => {
			const inString = openQuote !== null;
			if (!inString && isTomlHeader(line)) {
				const name = codexServerHeader(line)?.name;
				dropping = name !== undefined && owned.has(name);
			}
			openQuote = openQuoteAfter(line, openQuote);
			if (!inString && CODEX_BLOCK_LINES.has(line.trim())) return false;
			return !dropping || (!inString && line.trimStart().startsWith("#"));
		})
		.join("\n");
}

/**
 * Removes the owned tables and the block's own lines: inside the markers while
 * both are in place, anywhere once Codex dropped one. Other tables and comments stay.
 */
function stripCodexServers(
	content: string,
	owned: ReadonlySet<string>,
): string {
	const fence = codexFence(content);
	if (!fence) return dropCodexTables(content, owned);
	return (
		content.slice(0, fence.start) +
		dropCodexTables(content.slice(fence.start, fence.end), owned) +
		content.slice(fence.end)
	);
}

function tomlString(value: string): string {
	return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

function codexServerTable(name: string, config: PluginMcpServerConfig): string {
	const lines = [`[mcp_servers.${name}]`];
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
				.map(([key, val]) => `${key} = ${tomlString(val)}`)
				.join(", ");
			lines.push(`env = { ${pairs} }`);
		}
	}
	return lines.join("\n");
}

function codexMcpSpec(
	desired: Record<string, PluginMcpServerConfig>,
	filePath: string,
	owned: ReadonlySet<string>,
): ManagedTomlBlockSpec {
	return {
		markerStart: CODEX_MARKER_START,
		markerEnd: CODEX_MARKER_END,
		getFilePath: () => filePath,
		fileLabel: "Codex config.toml",
		removeLabel: "Codex managed MCP servers",
		fileMode: 0o644,
		isManagedTable: (tableLines) =>
			/^\s*\[mcp_servers\./.test(tableLines[0] ?? ""),
		stripBlock: (existing) => stripCodexServers(existing, owned),
		buildBlock: (base) => {
			// A user-defined [mcp_servers.<name>] outside our block wins: a
			// duplicate TOML table would break Codex's config parse entirely.
			const userServers = new Set(
				tomlTables(base).flatMap(
					({ header }) => codexServerHeader(header)?.name ?? [],
				),
			);
			const entries = Object.entries(desired).filter(
				([name]) => !userServers.has(name),
			);
			if (entries.length === 0) return "";
			return [
				CODEX_MARKER_START,
				...CODEX_BLOCK_COMMENT,
				...entries.map(([name, config]) => codexServerTable(name, config)),
				CODEX_MARKER_END,
			].join("\n");
		},
	};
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
	const homeDir = options.homeDir ?? os.homedir();
	const supersetHomeDir = options.supersetHomeDir ?? resolveAppHomeDir();
	const ledger = readLedger(supersetHomeDir);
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

	const codexPath = getCodexMcpConfigPath(options);
	let codexContent: string | null = null;
	try {
		codexContent = fs.existsSync(codexPath)
			? fs.readFileSync(codexPath, "utf-8")
			: null;
	} catch {
		// Unreadable file contributes nothing, per the contract above.
	}
	if (codexContent !== null) {
		const content = codexContent;
		const userContent = stripCodexServers(
			content,
			ownedCodexServers(content, ledger.files[codexPath]),
		);
		// Line-level parse of each [mcp_servers.<name>] table: enough for
		// matching (url/command), no TOML parser needed.
		// Values may be TOML basic ("...") or literal ('...') strings; both
		// are read so a single-quoted url still matches for dedup.
		const stringValue = (source: string, key: string) => {
			const match = source.match(
				new RegExp(`^\\s*${key}\\s*=\\s*(?:"([^"]+)"|'([^']+)')`, "m"),
			);
			return match?.[1] ?? match?.[2];
		};
		for (const { header, body } of tomlTables(userContent)) {
			const server = codexServerHeader(header);
			if (!server || server.subTable) continue;
			const { name } = server;
			const url = stringValue(body, "url");
			const command = stringValue(body, "command");
			const argsRaw = body.match(/^\s*args\s*=\s*\[([^\]]*)\]/m)?.[1];
			const args = argsRaw
				? [...argsRaw.matchAll(/"([^"]*)"|'([^']*)'/g)].map(
						(m) => m[1] ?? m[2] ?? "",
					)
				: undefined;
			record(name, { url, command, args }, "Codex");
		}
	}

	return [...bySourceAndName.values()].sort(
		(a, b) =>
			a.name.localeCompare(b.name) ||
			(a.source ?? "").localeCompare(b.source ?? ""),
	);
}

export function getDesiredMcpServersByAgent(
	desired: Record<string, PluginMcpServerConfig>,
	options: SyncManagedMcpServersOptions = {},
) {
	const external = readExternallyConfiguredMcpServers(options);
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

	return {
		claude: desiredForScope((source) => source === "Claude Code"),
		codex: desiredForScope((source) => source === "Codex"),
		pdev: Object.fromEntries(
			Object.entries(desiredForScope((source) => source === "pdev")).filter(
				([, config]) => !("url" in config && config.type === "sse"),
			),
		),
	};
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
	const supersetHomeDir = options.supersetHomeDir ?? resolveAppHomeDir();
	const scoped = getDesiredMcpServersByAgent(desired, options);
	const errors: unknown[] = [];
	const attempt = (sync: () => void) => {
		try {
			sync();
		} catch (error) {
			errors.push(error);
		}
	};

	for (const [name, config] of Object.entries(desired)) {
		if ("url" in config && config.type === "sse") {
			console.warn(`[agent-setup] pdev does not support SSE server ${name}`);
		}
	}

	const ledger = readLedger(supersetHomeDir);
	attempt(() =>
		syncJsonMcpServers(
			scoped.claude,
			getClaudeMcpConfigPath(options),
			"Claude",
			ledger,
		),
	);
	attempt(() =>
		syncJsonMcpServers(
			scoped.pdev,
			getPdevMcpConfigPath(options),
			"pdev",
			ledger,
		),
	);
	attempt(() => {
		const filePath = getCodexMcpConfigPath(options);
		const read = () =>
			fs.existsSync(filePath) ? fs.readFileSync(filePath, "utf-8") : "";
		const existing = read();
		const owned = ownedCodexServers(existing, ledger.files[filePath]);
		const spec = codexMcpSpec(scoped.codex, filePath, owned);
		if (Object.keys(scoped.codex).length === 0) {
			// Removing an absent block would reformat a user-owned config.
			if (
				owned.size > 0 ||
				existing.includes(CODEX_MARKER_START) ||
				existing.includes(CODEX_MARKER_END)
			) {
				removeManagedTomlBlock(spec);
			}
		} else {
			ensureManagedTomlBlock(spec);
		}
		const written = [...fencedCodexServers(read())];
		if (written.length === 0) {
			delete ledger.files[filePath];
		} else {
			ledger.files[filePath] = Object.fromEntries(
				written.map((name) => [name, hashMcpServerValue(scoped.codex[name])]),
			);
		}
	});
	attempt(() => writeLedger(supersetHomeDir, ledger));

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
