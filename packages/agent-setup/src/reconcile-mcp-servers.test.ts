import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { syncManagedMcpServers } from "./managed-mcp-servers";
import { reconcileMcpServers } from "./reconcile-mcp-servers";

let home: string;
let supersetHome: string;

const LINEAR = {
	type: "http" as const,
	url: "https://api.superset.sh/mcp/plugins/superset/linear",
};
const NOTION = {
	type: "http" as const,
	url: "https://api.superset.sh/mcp/plugins/superset/notion",
};

function claudeServers(): string[] {
	const file = path.join(home, ".claude.json");
	if (!fs.existsSync(file)) return [];
	return Object.keys(
		JSON.parse(fs.readFileSync(file, "utf-8")).mcpServers ?? {},
	);
}

function pdevServers(): string[] {
	const file = path.join(home, ".paradev", "agent", "mcp.json");
	if (!fs.existsSync(file)) return [];
	return Object.keys(
		JSON.parse(fs.readFileSync(file, "utf-8")).mcpServers ?? {},
	);
}

function codexServers(): string[] {
	const file = path.join(home, ".codex", "config.toml");
	if (!fs.existsSync(file)) return [];
	return [
		...fs.readFileSync(file, "utf-8").matchAll(/\[mcp_servers\.([^\]]+)\]/g),
	].map((match) => match[1] as string);
}

beforeEach(() => {
	home = fs.mkdtempSync(path.join(os.tmpdir(), "reconcile-home-"));
	supersetHome = fs.mkdtempSync(path.join(os.tmpdir(), "reconcile-superset-"));
});

afterEach(() => {
	for (const dir of [home, supersetHome]) {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

describe("reconcileMcpServers", () => {
	const opts = () => ({ homeDir: home, supersetHomeDir: supersetHome });

	test("writes the desired entries when they are missing", () => {
		reconcileMcpServers({ linear: LINEAR }, opts());
		expect(claudeServers()).toEqual(["linear"]);
		expect(codexServers()).toEqual(["linear"]);
	});

	test("repairs pdev's config when the other agents are already configured", () => {
		reconcileMcpServers({ linear: LINEAR }, opts());
		fs.unlinkSync(path.join(home, ".paradev", "agent", "mcp.json"));
		const reports = reconcileMcpServers({ linear: LINEAR }, opts());
		expect(reports.find((report) => report.agent === "pdev")).toEqual({
			agent: "pdev",
			stale: ["linear"],
			wrote: true,
		});
		expect(pdevServers()).toEqual(["linear"]);
	});

	test("does nothing when the config already agrees", () => {
		reconcileMcpServers({ linear: LINEAR }, opts());
		const reports = reconcileMcpServers({ linear: LINEAR }, opts());
		expect(reports.every((report) => !report.wrote)).toBe(true);
		expect(reports.map((report) => report.agent)).toContain("pdev");
	});

	test("does nothing for a dotted server name once it is written", () => {
		reconcileMcpServers({ "acme.tools": LINEAR }, opts());
		const reports = reconcileMcpServers({ "acme.tools": LINEAR }, opts());
		expect(reports.find((report) => report.agent === "codex")).toEqual({
			agent: "codex",
			stale: [],
			wrote: false,
		});
	});

	test("reaps a dotted server an older build wrote with a bare key", () => {
		const file = path.join(home, ".codex", "config.toml");
		fs.mkdirSync(path.dirname(file), { recursive: true });
		fs.writeFileSync(
			file,
			`# >>> superset managed mcp servers >>>\n[mcp_servers.acme]\nurl = "${LINEAR.url}"\n[mcp_servers.acme.tools]\nurl = "${LINEAR.url}"\n# <<< superset managed mcp servers <<<\n`,
		);

		const reports = reconcileMcpServers({ acme: LINEAR }, opts());
		expect(reports.find((report) => report.agent === "codex")?.stale).toEqual([
			"acme.*",
		]);
		expect(codexServers()).toEqual(["acme"]);
	});

	test("counts a Codex server the user defines only by a sub-table", () => {
		const file = path.join(home, ".codex", "config.toml");
		fs.mkdirSync(path.dirname(file), { recursive: true });
		const user = '[mcp_servers."acme".env]\nTOKEN = "t"\n';
		fs.writeFileSync(file, user);

		const reports = reconcileMcpServers({ acme: LINEAR }, opts());
		expect(reports.find((report) => report.agent === "codex")?.stale).toEqual(
			[],
		);
		expect(fs.readFileSync(file, "utf-8")).toBe(user);
	});

	test("does not report a matching pdev user alias as stale", () => {
		const file = path.join(home, ".paradev", "agent", "mcp.json");
		fs.mkdirSync(path.dirname(file), { recursive: true });
		const config = JSON.stringify({ mcpServers: { customLinear: LINEAR } });
		fs.writeFileSync(file, config);

		const reports = reconcileMcpServers({ linear: LINEAR }, opts());
		expect(reports.find((report) => report.agent === "pdev")).toEqual({
			agent: "pdev",
			stale: [],
			wrote: false,
		});
		expect(
			reconcileMcpServers({ linear: LINEAR }, opts()).every(
				(report) => !report.wrote,
			),
		).toBe(true);
		expect(fs.readFileSync(file, "utf-8")).toBe(config);
	});

	test("reaps an entry the desired set no longer names", () => {
		reconcileMcpServers({ linear: LINEAR, notion: NOTION }, opts());
		expect(claudeServers().sort()).toEqual(["linear", "notion"]);

		reconcileMcpServers({ linear: LINEAR }, opts());
		expect(claudeServers()).toEqual(["linear"]);
		expect(codexServers()).toEqual(["linear"]);
	});

	test("an empty desired set reaps every managed entry", () => {
		reconcileMcpServers({ linear: LINEAR, notion: NOTION }, opts());
		reconcileMcpServers({}, opts());
		expect(claudeServers()).toEqual([]);
		expect(codexServers()).toEqual([]);
		expect(pdevServers()).toEqual([]);
	});

	test("compares normalized stdio entries instead of rewriting every session", () => {
		const desired = { local: { command: "local-mcp" } };
		reconcileMcpServers(desired, opts());
		expect(
			reconcileMcpServers(desired, opts()).every((report) => !report.wrote),
		).toBe(true);
	});

	test("leaves a server the user configured themselves", () => {
		reconcileMcpServers({ linear: LINEAR }, opts());
		const file = path.join(home, ".claude.json");
		const root = JSON.parse(fs.readFileSync(file, "utf-8"));
		root.mcpServers.mine = { type: "http", url: "https://example.invalid" };
		fs.writeFileSync(file, JSON.stringify(root));

		reconcileMcpServers({}, opts());
		expect(claudeServers()).toEqual(["mine"]);
	});
});

describe("syncManagedMcpServers", () => {
	test("is the writer reconcile defers to", () => {
		syncManagedMcpServers(
			{ linear: LINEAR },
			{ homeDir: home, supersetHomeDir: supersetHome },
		);
		expect(claudeServers()).toEqual(["linear"]);
	});
});

test("reconcile reads the config dirs the sync writes to", () => {
	const codexHome = path.join(home, "work", "codex");
	const claudeDir = path.join(home, "work", "claude");
	const options = {
		homeDir: home,
		supersetHomeDir: supersetHome,
		env: { CODEX_HOME: codexHome, CLAUDE_CONFIG_DIR: claudeDir },
	};
	syncManagedMcpServers({ linear: LINEAR }, options);
	const reports = reconcileMcpServers({ linear: LINEAR }, options);
	expect(reports.filter((report) => report.stale.length > 0)).toEqual([]);
	expect(fs.existsSync(path.join(home, ".codex", "config.toml"))).toBe(false);
	expect(fs.existsSync(path.join(home, ".claude.json"))).toBe(false);
});
