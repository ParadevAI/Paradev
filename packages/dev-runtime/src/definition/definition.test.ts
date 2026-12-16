import { describe, expect, test } from "bun:test";
import type { PluginRef } from "../skills/pluginReader/index.ts";
import {
	buildSkillIndex,
	type SkillEntry,
} from "../skills/skillIndex/index.ts";
import { createSkillStore } from "../skills/skillStore/index.ts";
import {
	buildDevDefinition,
	type DevDefinitionInput,
	type TurnApp,
} from "./definition.ts";

const GITHUB: TurnApp = {
	name: "plugin-github",
	displayName: "Github",
	description: "your owner's Github",
	path: "apps/plugins/github/mcp",
	accounts: ["Alice"],
};

const SKETCHES: SkillEntry = {
	name: "platform-guide",
	description: "A platform skill.",
	version: null,
	source: "platform",
};
const CI_TRIAGE: SkillEntry = {
	name: "ci-triage",
	description: "Diagnose a failing run.",
	version: "1.0.4",
	source: "plugin",
	plugin: "github",
};
const STANDUP: SkillEntry = {
	name: "standup-summary",
	description: "How to write a standup summary.",
	version: null,
	source: "dev",
};

const input = (overrides: Partial<DevDefinitionInput>): DevDefinitionInput => ({
	devId: "dev-1",
	chatId: "chat-1",
	dev: { kind: "personal", name: "Juniper", description: "" },
	groupName: null,
	ownerName: null,
	ownerOneToOne: false,
	devAsk: false,
	apps: [GITHUB],
	skills: [SKETCHES, CI_TRIAGE],
	dailyTokens: 20_000_000,
	...overrides,
});

describe("a Dev's definition for a turn", () => {
	test("a personal Dev serves its owner with the owner's apps and plugin skills", () => {
		const definition = buildDevDefinition(
			input({
				dev: { kind: "personal", name: "Juniper", description: "Tracks bills" },
				ownerName: "Alice",
				ownerOneToOne: true,
			}),
		);
		expect(definition.instructions).toEqual({
			identity: {
				kind: "personal",
				name: "Juniper",
				ownerName: "Alice",
				description: "Alice's personal Dev · Tracks bills",
			},
			agentDir: "/agent",
			chatId: "chat-1",
			ownerOneToOne: true,
			devAsk: false,
		});
		expect(definition.apps).toEqual([GITHUB]);
		expect(definition.skills).toEqual([SKETCHES, CI_TRIAGE]);
		expect(definition.model).toEqual({
			id: "anthropic/claude-sonnet-5.5",
			tiers: {
				fast: ["anthropic/claude-haiku-5.5"],
				medium: ["anthropic/claude-sonnet-5.5"],
				strong: ["anthropic/claude-opus-5.5"],
			},
		});
		expect(definition.limits).toEqual({
			stepBudgetMs: 600_000,
			dailyTokens: 20_000_000,
		});
		expect(definition.approvals).toEqual({
			default: "ask-destructive",
			apps: {},
		});
		expect(definition.boxEnv.HOME).toBe("/home/dev");
	});

	test("the owner's approval settings replace the default", () => {
		const approvals = {
			default: "ask-destructive" as const,
			apps: { "plugin-github": "never-ask" as const },
		};
		expect(buildDevDefinition(input({ approvals })).approvals).toEqual(
			approvals,
		);
	});

	test("a group's Dev serves its group and gets no apps or plugin skills", () => {
		const definition = buildDevDefinition(
			input({
				dev: { kind: "group", name: "Wren", description: "" },
				groupName: "Goa trip",
			}),
		);
		expect(definition.instructions.identity).toEqual({
			kind: "group",
			name: "Wren",
			groupName: "Goa trip",
		});
		expect(definition.apps).toEqual([]);
		expect(definition.skills).toEqual([SKETCHES]);
	});

	test("an added Dev gets no apps or plugin skills, and keeps its own skills", () => {
		const definition = buildDevDefinition(
			input({
				dev: {
					kind: "added",
					name: "Standup",
					description: "Runs the standup.",
				},
				groupName: "Team",
				skills: [SKETCHES, CI_TRIAGE, STANDUP],
			}),
		);
		expect(definition.instructions.identity).toEqual({
			kind: "added",
			name: "Standup",
			groupName: "Team",
			description: "Runs the standup.",
		});
		expect(definition.apps).toEqual([]);
		expect(definition.skills).toEqual([SKETCHES, STANDUP]);
	});

	test("a Dev whose plugin has no bundle at its version keeps the plugin's tools, without its skills", async () => {
		const missing: PluginRef[] = [];
		const skills = await buildSkillIndex({
			store: createSkillStore({
				platform: [],
				readPlugin: async () => null,
				devFiles: {},
			}),
			plugins: [
				{ name: "github", marketplace: "organization-o1", version: "1.0.4" },
			],
			onMissingBundle: (plugin) => missing.push(plugin),
		});
		const definition = buildDevDefinition(
			input({ ownerName: "Alice", skills }),
		);
		expect(definition.apps).toEqual([GITHUB]);
		expect(definition.skills).toEqual([]);
		expect(missing).toEqual([
			{ name: "github", marketplace: "organization-o1", version: "1.0.4" },
		]);
	});
});
