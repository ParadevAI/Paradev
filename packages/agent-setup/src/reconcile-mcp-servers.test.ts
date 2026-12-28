import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
	applyMcpSync,
	prepareMcpSync,
	syncManagedMcpServers,
} from "./managed-mcp-servers";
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

	test.each([
		"invalid",
		"unreadable",
	])("isolates %s Codex configs from host provisioning", (kind) => {
		const file = path.join(home, ".codex", "config.toml");
		fs.mkdirSync(path.dirname(file), { recursive: true });
		if (kind === "invalid") fs.writeFileSync(file, "[unterminated\n");
		else fs.mkdirSync(file);

		const reports = reconcileMcpServers({ linear: LINEAR }, opts());

		expect(claudeServers()).toEqual(["linear"]);
		expect(pdevServers()).toEqual(["linear"]);
		const codex = reports.find((report) => report.agent === "codex");
		expect(codex?.wrote).toBe(false);
		expect(codex?.error).toContain("Codex");
		if (kind === "invalid")
			expect(fs.readFileSync(file, "utf8")).toBe("[unterminated\n");
		else expect(fs.statSync(file).isDirectory()).toBe(true);
	});

	test("repairs a changed Codex URL when the other agents already match", () => {
		const file = path.join(home, ".codex", "config.toml");
		syncManagedMcpServers({ linear: LINEAR }, opts());
		syncManagedMcpServers(
			{ linear: NOTION },
			{
				...opts(),
				env: { CODEX_HOME: path.join(home, "other-codex") },
			},
		);

		const reports = reconcileMcpServers({ linear: NOTION }, opts());
		expect(reports.filter((report) => report.wrote)).toEqual([
			{ agent: "codex", stale: ["linear"], wrote: true },
		]);
		expect(fs.readFileSync(file, "utf8")).toContain(NOTION.url);
	});

	test("reports an intervening Codex edit without blocking the other agents", () => {
		const plan = prepareMcpSync({ linear: LINEAR }, opts());
		const file = path.join(home, ".codex", "config.toml");
		fs.mkdirSync(path.dirname(file), { recursive: true });
		fs.writeFileSync(file, 'model = "mine"\n');

		const result = applyMcpSync(plan);

		expect(result.codex.wrote).toBe(false);
		expect(result.codex.error).toContain("changed during sync");
		expect(result.claude.wrote && result.pdev.wrote).toBe(true);
		expect(fs.readFileSync(file, "utf8")).toBe('model = "mine"\n');
	});

	test("isolates a rejected Codex plan and keeps the error visible on the next host pass", () => {
		const desired = { local: { command: "echo", env: { ["__proto__"]: "x" } } };
		reconcileMcpServers(desired, opts());
		expect(claudeServers()).toEqual(["local"]);
		expect(pdevServers()).toEqual(["local"]);

		const reports = reconcileMcpServers(desired, opts());
		expect(reports.every((report) => !report.wrote)).toBe(true);
		expect(reports.find((report) => report.agent === "codex")?.error).toContain(
			"Codex",
		);
	});

	test("reaps a quoted Codex table when only Codex is stale", () => {
		reconcileMcpServers({ linear: LINEAR }, opts());
		const file = path.join(home, ".codex", "config.toml");
		fs.writeFileSync(
			file,
			`[ "mcp_servers" . "lin\\u0065ar" ]\nurl = '${LINEAR.url}'\n`,
		);
		fs.unlinkSync(path.join(home, ".claude.json"));
		fs.unlinkSync(path.join(home, ".paradev", "agent", "mcp.json"));

		const reports = reconcileMcpServers({}, opts());

		expect(reports.filter((r) => r.wrote)).toEqual([
			{ agent: "codex", stale: ["linear"], wrote: true },
		]);
		expect(fs.existsSync(file)).toBe(false);
	});

	test("a header in an example cannot hide a missing Codex server", () => {
		reconcileMcpServers({ linear: LINEAR }, opts());
		const file = path.join(home, ".codex", "config.toml");
		const example = "developer_instructions = '''\n[mcp_servers.linear]\n'''\n";
		fs.writeFileSync(file, example);

		const reports = reconcileMcpServers({ linear: LINEAR }, opts());

		expect(reports.filter((r) => r.wrote)).toEqual([
			{ agent: "codex", stale: ["linear"], wrote: true },
		]);
		expect(fs.readFileSync(file, "utf8")).toContain(`${example}\n# >>>`);
	});

	test("reaps its Codex table after Codex drops the start marker", () => {
		reconcileMcpServers({ linear: LINEAR }, opts());
		fs.writeFileSync(
			path.join(home, ".codex", "config.toml"),
			`[mcp_servers.linear]\nurl = "${LINEAR.url}"\n\n[mcp_servers.mine]\ncommand = "echo"\n# <<< superset managed mcp servers <<<\n`,
		);

		const reports = reconcileMcpServers({}, opts());
		expect(reports.find((report) => report.agent === "codex")?.stale).toEqual([
			"linear",
		]);
		expect(codexServers()).toEqual(["mine"]);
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
