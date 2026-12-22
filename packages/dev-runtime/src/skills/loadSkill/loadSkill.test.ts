import { afterEach, describe, expect, test } from "bun:test";
import type {
	ExtensionAPI,
	ToolDefinition,
} from "@earendil-works/pi-coding-agent";
import {
	packPluginBundle,
	unpackPluginBundle,
} from "@superset/shared/plugins/bundle";
import { buildSkillIndex, type SkillEntry } from "../skillIndex/skillIndex.ts";
import { createSkillStore, type SkillStore } from "../skillStore/skillStore.ts";
import { loadSkillExtension } from "./loadSkill.ts";

const skillMd = (name: string, body: string) =>
	`---\nname: ${name}\ndescription: About ${name}.\n---\n\n${body}\n`;

const bundle = (body: string) =>
	packPluginBundle(
		new Map([
			["plugin.json", new TextEncoder().encode('{"name":"github"}')],
			[
				"skills/ci-triage/SKILL.md",
				new TextEncoder().encode(skillMd("ci-triage", body)),
			],
		]),
	);

function loadSkill(index: SkillEntry[], store: SkillStore) {
	let tool: ToolDefinition | undefined;
	loadSkillExtension({ index, store })({
		registerTool: (t: ToolDefinition) => void (tool = t),
	} as unknown as ExtensionAPI);
	return async (name: string) => {
		const result = await tool!.execute(
			"call-1",
			{ name } as never,
			undefined,
			undefined,
			{} as never,
		);
		return {
			text: (result.content[0] as { text: string }).text,
			details: result.details,
		};
	};
}

const realFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = realFetch;
});

describe("load_skill", () => {
	test("loading a platform skill makes no box call", async () => {
		const boxCalls: string[] = [];
		globalThis.fetch = (async (url: string) => {
			boxCalls.push(String(url));
			throw new Error("the box was called");
		}) as unknown as typeof fetch;
		const store = createSkillStore({
			platform: [
				{
					name: "dev-sketches",
					folder: "dev-sketches",
					description: "How to sketch.",
					text: skillMd("dev-sketches", "Draw it."),
				},
			],
			readPlugin: async () => {
				throw new Error("the plugin reader was called");
			},
			devFiles: {},
		});
		const index = await buildSkillIndex({ store, plugins: [] });
		const result = await loadSkill(index, store)("dev-sketches");
		expect(result.text).toStartWith(
			"Skill dev-sketches. Its files are in ~/.agents/skills/dev-sketches.",
		);
		expect(result.text).toContain("Draw it.");
		expect(result.details).toEqual({ folder: "~/.agents/skills/dev-sketches" });
		expect(boxCalls).toEqual([]);
	});

	test("an unknown name is an error that lists the skills there are", async () => {
		const store = createSkillStore({
			platform: [
				{
					name: "dev-sketches",
					folder: "dev-sketches",
					description: "How to sketch.",
					text: "",
				},
			],
			readPlugin: async () => null,
			devFiles: {},
		});
		const index = await buildSkillIndex({ store, plugins: [] });
		await expect(loadSkill(index, store)("dev-sketch")).rejects.toThrow(
			'There is no skill named "dev-sketch". Your skills: dev-sketches.',
		);
	});

	test("a plugin skill is read at the version in the turn's index, not a newer one", async () => {
		const bundles: Record<string, Uint8Array> = {
			"1.0.0": bundle("Version one."),
			"1.1.0": bundle("Version two."),
		};
		const read: string[] = [];
		const store = createSkillStore({
			platform: [],
			readPlugin: async ({ name, version }) => {
				read.push(`${name}@${version}`);
				const packed = bundles[version];
				return packed ? { version, tree: unpackPluginBundle(packed) } : null;
			},
			devFiles: {},
		});
		const index = await buildSkillIndex({
			store,
			plugins: [
				{ name: "github", marketplace: "organization-o1", version: "1.0.0" },
			],
		});
		const result = await loadSkill(index, store)("ci-triage");
		expect(result.text).toContain("Version one.");
		expect(result.text).not.toContain("Version two.");
		expect(read).toEqual(["github@1.0.0"]);
	});
});
