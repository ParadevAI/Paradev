import { afterEach, beforeEach, expect, test } from "bun:test";
import {
	chmodSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	packPluginBundle,
	pluginBundleHash,
} from "@superset/shared/plugins/bundle";
import { buildSkillIndex } from "../skillIndex/skillIndex.ts";
import { createSkillStore } from "../skillStore/skillStore.ts";
import { createPluginReader, type OrganizationBundle } from "./pluginReader.ts";

const ORGANIZATION = "organization-o1";
const skillMd = (name: string) =>
	`---\nname: ${name}\ndescription: About ${name}.\n---\n`;

let shippedDir: string;

beforeEach(() => {
	shippedDir = mkdtempSync(join(tmpdir(), "shipped-plugins-"));
	const tools = join(shippedDir, "tools");
	mkdirSync(join(tools, "skills", "check", "scripts"), { recursive: true });
	writeFileSync(
		join(tools, "plugin.json"),
		'{"name":"tools","version":"2.0.0"}',
	);
	writeFileSync(join(tools, "skills", "check", "SKILL.md"), skillMd("check"));
	const script = join(tools, "skills", "check", "scripts", "check.sh");
	writeFileSync(script, "#!/bin/sh\necho ok\n");
	chmodSync(script, 0o755);
});

afterEach(() => {
	rmSync(shippedDir, { recursive: true, force: true });
});

function storeWith(
	readOrganizationBundle: () => Promise<OrganizationBundle | null> = async () =>
		null,
) {
	return createSkillStore({
		platform: [],
		readPlugin: createPluginReader({ shippedDir, readOrganizationBundle }),
		devFiles: {},
	});
}

test("a first-party plugin's skills are read from the shipped tree, with their modes", async () => {
	const store = storeWith();
	const index = await buildSkillIndex({
		store,
		plugins: [{ name: "tools", marketplace: "superset", version: "2.0.0" }],
	});
	expect(index).toEqual([
		{
			name: "check",
			description: "About check.",
			version: "2.0.0",
			source: "plugin",
			plugin: "tools",
			marketplace: "superset",
		},
	]);
	const tree = await store.pluginSkillTree({
		plugin: "tools",
		marketplace: "superset",
		version: "2.0.0",
		folder: "check",
	});
	expect([...tree.executable]).toEqual(["scripts/check.sh"]);
});

test("the shipped version wins over a different installed version", async () => {
	const index = await buildSkillIndex({
		store: storeWith(),
		plugins: [{ name: "tools", marketplace: "superset", version: "1.0.0" }],
	});
	expect(index.map((entry) => entry.version)).toEqual(["2.0.0"]);
});

test("an organization plugin's skills are read from its stored bundle", async () => {
	const bundle = packPluginBundle(
		new Map([
			["plugin.json", new TextEncoder().encode('{"name":"deploys"}')],
			["skills/ship/SKILL.md", new TextEncoder().encode(skillMd("ship"))],
		]),
	);
	const index = await buildSkillIndex({
		store: storeWith(async () => ({
			version: "3.1.0",
			contentHash: pluginBundleHash(bundle),
			bundle,
		})),
		plugins: [{ name: "deploys", marketplace: ORGANIZATION, version: "3.0.0" }],
	});
	expect(index).toEqual([
		{
			name: "ship",
			description: "About ship.",
			version: "3.1.0",
			source: "plugin",
			plugin: "deploys",
			marketplace: ORGANIZATION,
		},
	]);
});

test("an organization bundle that does not match its hash is refused", async () => {
	const bundle = packPluginBundle(
		new Map([["plugin.json", new TextEncoder().encode('{"name":"deploys"}')]]),
	);
	const store = storeWith(async () => ({
		version: "3.1.0",
		contentHash: "0".repeat(64),
		bundle,
	}));
	await expect(
		store.pluginSkills({
			plugin: "deploys",
			marketplace: ORGANIZATION,
			version: "3.1.0",
		}),
	).rejects.toThrow("does not match its hash");
});

test("the API build ships the first-party plugin trees with every route", () => {
	const config = readFileSync(
		join(import.meta.dir, "../../../../../apps/api/next.config.ts"),
		"utf8",
	);
	expect(config).toMatch(
		/outputFileTracingIncludes:\s*\{\s*"\/\*":\s*\["\.\.\/\.\.\/plugins\/\*\*\/\*"\]/,
	);
});
