import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { writeInstalledPlugins } from "./installed-plugins";
import { writePluginTree } from "./plugin-cache";
import {
	findAvailablePlugin,
	installPlugin,
	ledgerWithPlugin,
	listAvailable,
	refreshMarketplaces,
} from "./plugin-install";
import { MARKETPLACE_FILE } from "./plugin-marketplace";
import { marketplacesDir, writeKnownMarketplaces } from "./plugin-state";

const update = {
	name: "tools",
	marketplace: "organization-o",
	version: "1.1.0",
	installPath: "/cache/tools/1.1.0",
};

describe("ledgerWithPlugin", () => {
	test("an update keeps a plugin the member disabled disabled", () => {
		const ledger = ledgerWithPlugin(
			[{ ...update, version: "1.0.0", installedAt: "then", enabled: false }],
			update,
			"now",
		);
		expect(ledger).toEqual([{ ...update, installedAt: "now", enabled: false }]);
	});

	test("a new plugin is enabled", () => {
		expect(ledgerWithPlugin([], update, "now")[0]?.enabled).toBe(true);
	});
});

describe("findAvailablePlugin", () => {
	let home: string;
	let clone: string;
	const previousHome = process.env.SUPERSET_HOME_DIR;

	const writeManifest = (plugins: string[]) =>
		fs.writeFileSync(
			path.join(clone, MARKETPLACE_FILE),
			JSON.stringify({
				name: "superset",
				plugins: plugins.map((name) => ({ name, source: `./plugins/${name}` })),
			}),
		);

	beforeEach(() => {
		home = fs.mkdtempSync(path.join(os.tmpdir(), "find-available-"));
		process.env.SUPERSET_HOME_DIR = home;
		clone = path.join(home, "clone");
		fs.mkdirSync(clone);
		writeManifest(["linear"]);
		writeKnownMarketplaces({
			superset: {
				source: { kind: "github", repo: "o/r", ref: "main" },
				installLocation: clone,
				lastUpdated: "then",
			},
		});
	});

	afterEach(() => {
		if (previousHome === undefined) delete process.env.SUPERSET_HOME_DIR;
		else process.env.SUPERSET_HOME_DIR = previousHome;
		fs.rmSync(home, { recursive: true, force: true });
	});

	test("refreshes a clone made before the plugin was added", async () => {
		const found = await findAvailablePlugin("autumn", "superset", async () => {
			writeManifest(["linear", "autumn"]);
			return [];
		});
		expect(found.entry.name).toBe("autumn");
	});

	test("does not refresh when the clone already has the plugin", async () => {
		let refreshed = false;
		await findAvailablePlugin("linear", undefined, async () => {
			refreshed = true;
			return [];
		});
		expect(refreshed).toBe(false);
	});

	test("names the refresh failure when the plugin is still missing", async () => {
		await expect(
			findAvailablePlugin("autumn", "superset", async () => [
				"superset: offline",
			]),
		).rejects.toMatchObject({
			suggestion: "Some marketplaces could not be updated: superset: offline",
		});
	});
});

describe("refreshMarketplaces", () => {
	let home: string;
	const previousHome = process.env.SUPERSET_HOME_DIR;
	const git = (cwd: string, ...args: string[]) =>
		execFileSync("git", args, { cwd, stdio: "ignore" });
	const manifest = (dir: string, plugins: string[]) =>
		fs.writeFileSync(
			path.join(dir, MARKETPLACE_FILE),
			JSON.stringify({
				name: "superset",
				plugins: plugins.map((name) => ({ name, source: `./plugins/${name}` })),
			}),
		);
	const commit = (dir: string) =>
		git(
			dir,
			"-c",
			"user.name=t",
			"-c",
			"user.email=t@t",
			"-c",
			"commit.gpgsign=false",
			"commit",
			"-qam",
			"x",
		);

	beforeEach(() => {
		home = fs.mkdtempSync(path.join(os.tmpdir(), "refresh-"));
		process.env.SUPERSET_HOME_DIR = home;
	});

	afterEach(() => {
		if (previousHome === undefined) delete process.env.SUPERSET_HOME_DIR;
		else process.env.SUPERSET_HOME_DIR = previousHome;
		fs.rmSync(home, { recursive: true, force: true });
	});

	test("a marketplace that cannot be fetched does not keep the next one stale", async () => {
		const origin = path.join(home, "origin");
		fs.mkdirSync(origin);
		git(origin, "init", "-q", "-b", "main");
		manifest(origin, ["linear"]);
		git(origin, "add", ".");
		commit(origin);

		const broken = path.join(marketplacesDir(), "broken");
		const superset = path.join(marketplacesDir(), "superset");
		fs.mkdirSync(broken, { recursive: true });
		git(broken, "init", "-q");
		git(broken, "remote", "add", "origin", path.join(home, "missing"));
		git(home, "clone", "-q", origin, superset);

		manifest(origin, ["linear", "autumn"]);
		commit(origin);

		const source = { kind: "github" as const, repo: "o/r", ref: "main" };
		writeKnownMarketplaces({
			broken: { source, installLocation: broken, lastUpdated: "then" },
			superset: { source, installLocation: superset, lastUpdated: "then" },
		});

		const failures = await refreshMarketplaces();
		expect(failures).toHaveLength(1);
		expect(failures[0]).toStartWith("broken:");
		expect(listAvailable().map((a) => a.entry.name)).toContain("autumn");
	});
});

describe("installPlugin --update", () => {
	let home: string;
	const previousHome = process.env.SUPERSET_HOME_DIR;

	beforeEach(() => {
		home = fs.mkdtempSync(path.join(os.tmpdir(), "install-update-"));
		process.env.SUPERSET_HOME_DIR = home;
	});

	afterEach(() => {
		if (previousHome === undefined) delete process.env.SUPERSET_HOME_DIR;
		else process.env.SUPERSET_HOME_DIR = previousHome;
		fs.rmSync(home, { recursive: true, force: true });
	});

	test("a refused update leaves the installed tree as it was", async () => {
		const market = path.join(home, "market");
		const plugin = path.join(market, "plugins", "tool");
		const skills = ["alpha", "beta", "gamma"];
		fs.mkdirSync(plugin, { recursive: true });
		fs.writeFileSync(
			path.join(market, MARKETPLACE_FILE),
			JSON.stringify({
				name: "local",
				plugins: [{ name: "tool", source: "./plugins/tool", version: "1.0.0" }],
			}),
		);
		const manifest = JSON.stringify({ name: "tool", version: "1.0.0" });
		fs.writeFileSync(path.join(plugin, "plugin.json"), manifest);
		const tree = new Map([["plugin.json", Buffer.from(manifest)]]);
		for (const skill of skills) {
			const file = path.join(plugin, "skills", skill, "SKILL.md");
			fs.mkdirSync(path.dirname(file), { recursive: true });
			fs.writeFileSync(file, `---\nname: ${skill}\n---\n`);
			tree.set(`skills/${skill}/SKILL.md`, fs.readFileSync(file));
		}
		writeKnownMarketplaces({
			local: {
				source: { kind: "path", path: market },
				installLocation: market,
				lastUpdated: "then",
			},
		});
		const installPath = writePluginTree("local", "tool", "1.0.0", tree);
		writeInstalledPlugins([
			{
				name: "tool",
				marketplace: "local",
				version: "1.0.0",
				installPath,
				installedAt: "then",
				enabled: true,
			},
		]);
		const installed = () =>
			skills.filter((skill) =>
				fs.existsSync(path.join(installPath, "skills", skill, "SKILL.md")),
			);

		fs.chmodSync(path.join(plugin, "skills", "gamma", "SKILL.md"), 0);
		await expect(
			installPlugin("tool", "local", { update: true }),
		).rejects.toThrow();
		expect(installed()).toEqual(skills);

		fs.renameSync(path.join(plugin, "skills"), path.join(market, "shared"));
		fs.symlinkSync(path.join(market, "shared"), path.join(plugin, "skills"));
		await expect(
			installPlugin("tool", "local", { update: true }),
		).rejects.toThrow("cannot ship a symlink");
		expect(installed()).toEqual(skills);
		expect(fs.readdirSync(path.dirname(installPath))).toEqual(["1.0.0"]);
	});
});
