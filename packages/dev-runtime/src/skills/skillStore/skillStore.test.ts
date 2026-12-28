import { expect, test } from "bun:test";
import { createSkillStore } from "./skillStore.ts";

test("the Dev's own skills come from the copy of its folder; a missing name falls back to the folder's", () => {
	const store = createSkillStore({
		platform: [],
		readPlugin: async () => null,
		devFiles: {
			"skills/standup/SKILL.md":
				'---\r\ndescription: "Run the standup."\r\n---\r\nSteps.',
			"skills/standup/notes.md": "not a skill",
			"AGENTS.md": "not a skill",
		},
	});
	expect(store.devSkills()).toEqual([
		{
			name: "standup",
			folder: "standup",
			description: "Run the standup.",
			text: '---\r\ndescription: "Run the standup."\r\n---\r\nSteps.',
		},
	]);
});

test("a plugin with no bundle at that version is an error", async () => {
	const store = createSkillStore({
		platform: [],
		readPlugin: async () => null,
		devFiles: {},
	});
	await expect(
		store.pluginSkills({
			plugin: "github",
			marketplace: "organization-o1",
			version: "9.9.9",
		}),
	).rejects.toThrow("The github plugin has no bundle at version 9.9.9");
});
