import { expect, test } from "bun:test";
import { createSkillStore } from "../skillStore/skillStore.ts";
import { buildSkillIndex, skillsPrompt } from "./skillIndex.ts";

test("the index lists platform, then plugin, then the Dev's own skills, each name once", async () => {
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
	const index = await buildSkillIndex({
		store: {
			...store,
			pluginSkills: async () => ({
				version: "1.0.4",
				skills: [
					{
						name: "ci-triage",
						folder: "ci-triage",
						description: "Triage CI.",
						text: "",
					},
				],
			}),
			devSkills: () => [
				{
					name: "dev-sketches",
					folder: "dev-sketches",
					description: "Mine.",
					text: "",
				},
				{
					name: "standup",
					folder: "standup",
					description: "Run the standup.",
					text: "",
				},
			],
		},
		plugins: [{ name: "github", marketplace: "superset", version: "1.0.4" }],
	});
	expect(index).toEqual([
		{
			name: "dev-sketches",
			description: "How to sketch.",
			version: null,
			source: "platform",
		},
		{
			name: "ci-triage",
			description: "Triage CI.",
			version: "1.0.4",
			source: "plugin",
			plugin: "github",
			marketplace: "superset",
		},
		{
			name: "standup",
			description: "Run the standup.",
			version: null,
			source: "dev",
		},
	]);
	expect(skillsPrompt(index)[0]).toContain(
		"- ci-triage: Triage CI.\n- standup: Run the standup.",
	);
	expect(skillsPrompt([])).toEqual([]);
});
