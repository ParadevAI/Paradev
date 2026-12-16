import { describe, expect, test } from "bun:test";
import {
	buildDevDefinition,
	type DevDefinitionInput,
	PLATFORM_SKILLS,
	type TurnApp,
} from "./definition.ts";

const GITHUB: TurnApp = {
	name: "plugin-github",
	displayName: "Github",
	description: "your owner's Github",
	path: "apps/plugins/github/mcp",
	accounts: ["Alice"],
};

const SKILL_MD = `---
name: standup-summary
description: How to write a standup summary.
---

# A useful standup summary
`;

const input = (overrides: Partial<DevDefinitionInput>): DevDefinitionInput => ({
	devId: "dev-1",
	chatId: "chat-1",
	dev: { kind: "personal", name: "Juniper", description: "" },
	groupName: null,
	ownerName: null,
	ownerOneToOne: false,
	devAsk: false,
	apps: [GITHUB],
	plugins: [
		{
			name: "github",
			version: "1.0.4",
			skills: [{ name: "ci-triage", description: "Diagnose a failing run." }],
		},
	],
	listing: null,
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
		expect(definition.skills).toEqual([
			...PLATFORM_SKILLS,
			{
				name: "ci-triage",
				description: "Diagnose a failing run.",
				version: "1.0.4",
				source: "plugin",
				plugin: "github",
			},
		]);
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
		expect(definition.approvals).toEqual({ destructiveHint: "allow" });
		expect(definition.boxEnv.HOME).toBe("/home/dev");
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
		expect(definition.skills).toEqual(PLATFORM_SKILLS);
	});

	test("an added Dev gets no apps, and its listing's skills are its own", () => {
		const definition = buildDevDefinition(
			input({
				dev: {
					kind: "added",
					name: "Standup",
					description: "Runs the standup.",
				},
				groupName: "Team",
				listing: {
					version: "1.2.0",
					files: {
						"skills/standup-summary/SKILL.md": SKILL_MD,
						"skills/standup-summary/notes.md": "not a skill",
					},
				},
			}),
		);
		expect(definition.instructions.identity).toEqual({
			kind: "added",
			name: "Standup",
			groupName: "Team",
			description: "Runs the standup.",
		});
		expect(definition.apps).toEqual([]);
		expect(definition.skills).toEqual([
			...PLATFORM_SKILLS,
			{
				name: "standup-summary",
				description: "How to write a standup summary.",
				version: "1.2.0",
				source: "dev",
			},
		]);
	});
});
