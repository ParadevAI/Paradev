import "../test/placeholder-env";
import { readdirSync, readFileSync } from "node:fs";
import { basename, join, relative } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { type AnyOperation, OPERATIONS } from "@superset/tools";
import { createMcpServer } from "../src/server";

const ROOT = join(import.meta.dir, "../../..");
const COMMANDS_DIR = join(ROOT, "packages/cli/src/commands");
const OPERATIONS_DIR = join(ROOT, "packages/tools/src/operations");

/**
 * CLI commands with no MCP tool. They drive the local desktop app, browser or
 * machine, or manage the CLI itself. A command that agents could use over MCP
 * belongs in `@superset/tools` instead of here.
 */
const CLI_ONLY = new Set([
	"auth login",
	"auth logout",
	"auth mcp-headers",
	"auth token",
	"auth whoami",
	"browser cdp",
	"browser console",
	"browser eval",
	"browser extensions install",
	"browser extensions list",
	"browser extensions pin",
	"browser extensions remove",
	"browser extensions unpin",
	"browser import-login",
	"browser list",
	"browser navigate",
	"browser open",
	"browser screenshot",
	"completion",
	"config check",
	"connections agents list",
	"connections agents remove",
	"connections agents set",
	"connections github connect",
	"connections github disconnect",
	"connections github status",
	"hosts add",
	"hosts remove",
	"hosts set-wake",
	"hosts wake",
	"integrations github connect",
	"integrations github disconnect",
	"integrations github status",
	"mcp call-tool",
	"mcp tools",
	"notifications show",
	"organization list",
	"organization switch",
	"panes close",
	"panes equalize",
	"panes focus",
	"panes list",
	"panes move",
	"panes new-tab",
	"panes open",
	"panes resize",
	"panes sidebar hide",
	"panes sidebar show",
	"panes split",
	"panes swap",
	"plugins connect",
	"plugins create",
	"plugins disable",
	"plugins enable",
	"plugins install",
	"plugins list",
	"plugins marketplace add",
	"plugins marketplace list",
	"plugins marketplace remove",
	"plugins organization access",
	"plugins organization list",
	"plugins organization sources add",
	"plugins organization sources list",
	"plugins organization sources remove",
	"plugins organization sources sync",
	"plugins publish",
	"plugins sync",
	"plugins uninstall",
	"plugins validate",
	"ports list",
	"ports port",
	"projects setup",
	"schema",
	"scripts add",
	"scripts delete",
	"scripts edit",
	"scripts list",
	"sessions open",
	"sessions questions",
	"settings get",
	"settings list",
	"settings reset",
	"settings set",
	"settings theme export",
	"settings theme get",
	"settings theme import",
	"settings theme list",
	"settings theme remove",
	"settings theme set",
	"skills list",
	"snapshot",
	"start",
	"status",
	"stop",
	"terminals attach",
	"update",
	"worktrees list",
	"worktrees open",
]);

const OPERATION_IMPORT =
	/import\s*(type\s+)?\{([^}]*)\}\s*from\s*"@superset\/tools\/operations\/([^"]+?)(?:\.ts)?"/g;

function listFiles(dir: string, keep: (path: string) => boolean): string[] {
	return readdirSync(dir, { recursive: true, encoding: "utf8" })
		.sort()
		.map((path) => join(dir, path))
		.filter(keep);
}

function isSource(path: string): boolean {
	return path.endsWith(".ts") && !/\.(node-)?test\.ts$/.test(path);
}

async function locateOperations(): Promise<
	Map<AnyOperation, { module: string; exportName: string }>
> {
	const known = new Set<unknown>(OPERATIONS);
	const located = new Map<
		AnyOperation,
		{ module: string; exportName: string }
	>();
	for (const file of listFiles(OPERATIONS_DIR, isSource)) {
		const exports: Record<string, unknown> = await import(file);
		for (const [exportName, value] of Object.entries(exports)) {
			if (known.has(value) && !located.has(value as AnyOperation)) {
				located.set(value as AnyOperation, {
					module: relative(OPERATIONS_DIR, file).replace(/\.ts$/, ""),
					exportName,
				});
			}
		}
	}
	return located;
}

/** Maps `module#exportName` to its local name, for each value imported from an operation module. */
function importedOperations(source: string): Map<string, string> {
	const imported = new Map<string, string>();
	for (const [, typeOnly, names = "", module] of source.matchAll(
		OPERATION_IMPORT,
	)) {
		if (typeOnly) continue;
		for (const specifier of names.split(",")) {
			if (/^\s*type\s/.test(specifier)) continue;
			const [exported, local] = specifier
				.trim()
				.split(/\s+as\s+/)
				.map((part) => part.trim());
			if (exported) imported.set(`${module}#${exported}`, local ?? exported);
		}
	}
	return imported;
}

function runsOperation(source: string, local: string): boolean {
	return new RegExp(
		`\\brunOperation\\(\\s*(?:[\\w.]+\\(\\s*)*${local}\\b`,
	).test(source);
}

async function listMcpTools(): Promise<string[]> {
	const [serverTransport, clientTransport] =
		InMemoryTransport.createLinkedPair();
	const client = new Client({ name: "check-tool-parity", version: "0" });
	await createMcpServer().connect(serverTransport);
	await client.connect(clientTransport);
	const { tools } = await client.listTools();
	await client.close();
	return tools.map((tool) => tool.name);
}

const failures: string[] = [];

const names = OPERATIONS.map((operation) => operation.name);
const paths = OPERATIONS.map((operation) => operation.cli.join(" "));
for (const [label, values] of [
	["MCP tool name", names],
	["CLI path", paths],
] as const) {
	const seen = new Set<string>();
	for (const value of values) {
		if (seen.has(value))
			failures.push(`Two operations share the ${label} "${value}".`);
		seen.add(value);
	}
}

const commands = new Map(
	listFiles(COMMANDS_DIR, (path) => basename(path) === "command.ts").map(
		(file) => [
			relative(COMMANDS_DIR, file).split(/[\\/]/).slice(0, -1).join(" "),
			readFileSync(file, "utf8"),
		],
	),
);

const located = await locateOperations();
for (const operation of OPERATIONS) {
	const path = operation.cli.join(" ");
	const where = located.get(operation);
	if (!where) {
		failures.push(
			`MCP tool ${operation.name} is not exported from a module in packages/tools/src/operations.`,
		);
		continue;
	}
	const source = commands.get(path);
	if (source === undefined) {
		failures.push(
			`MCP tool ${operation.name} has no CLI command: add packages/cli/src/commands/${operation.cli.join("/")}/command.ts.`,
		);
		continue;
	}
	const local = importedOperations(source).get(
		`${where.module}#${where.exportName}`,
	);
	if (!local || !runsOperation(source, local)) {
		failures.push(
			`CLI command "${path}" must run ${where.exportName} from @superset/tools/operations/${where.module} with runOperation(), the same operation as MCP tool ${operation.name}.`,
		);
	}
}

const sharedPaths = new Set(paths);
for (const path of commands.keys()) {
	const shared = sharedPaths.has(path);
	if (!shared && !CLI_ONLY.has(path)) {
		failures.push(
			`CLI command "${path}" has no MCP tool. Move its logic into an operation in packages/tools/src/operations so MCP gets it too, or add "${path}" to CLI_ONLY in packages/mcp/scripts/check-tool-parity.ts if agents must not call it.`,
		);
	}
	if (shared && CLI_ONLY.has(path)) {
		failures.push(
			`CLI command "${path}" runs a shared operation: remove it from CLI_ONLY.`,
		);
	}
}
for (const path of CLI_ONLY) {
	if (!commands.has(path)) {
		failures.push(
			`CLI_ONLY lists "${path}", but packages/cli/src/commands has no such command: remove it.`,
		);
	}
}

// The Dev MCP server in apps/api/src/app/mcp/agent is separate and has no CLI side.
const mcpTools = new Set(await listMcpTools());
for (const name of names) {
	if (!mcpTools.has(name)) {
		failures.push(
			`Operation ${name} is not registered on the MCP server: check packages/mcp/src/tools/register.ts.`,
		);
	}
}
for (const name of mcpTools) {
	if (!names.includes(name)) {
		failures.push(
			`MCP tool ${name} is not a shared operation. Add it as an operation in packages/tools/src/operations so the CLI gets it too.`,
		);
	}
}

if (failures.length > 0) {
	console.error(
		`CLI and MCP tools have drifted apart:\n\n${failures.map((line) => `- ${line}`).join("\n")}`,
	);
	process.exit(1);
}

console.log(
	`CLI and MCP agree: ${OPERATIONS.length} shared operations, ${CLI_ONLY.size} CLI-only commands.`,
);
