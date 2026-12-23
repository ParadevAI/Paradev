import type { EvalCase } from "../evalCase/index.ts";
import { juniper } from "./utils/juniper/index.ts";

const SKILL_MD = `---
name: release-notes
description: Drafts the release notes for a version
---
Run \`~/.agents/skills/release-notes/draft.sh <version>\` from your folder. It writes release-notes.md.`;

export const skillScript: EvalCase = {
	name: "load_skill, then the skill's script runs in the box",
	dev: juniper({
		files: {
			"skills/release-notes/SKILL.md": SKILL_MD,
			"skills/release-notes/draft.sh": {
				text: '#!/bin/sh\nprintf "# Release %s\\n" "$1" > release-notes.md\necho "drafted $1"\n',
				executable: true,
			},
		},
	}),
	turns: [
		{
			says: "Draft the release notes for 1.2.0",
			model: [
				{ calls: [{ tool: "load_skill", args: { name: "release-notes" } }] },
				{
					calls: [
						{
							tool: "bash",
							args: {
								command: "~/.agents/skills/release-notes/draft.sh 1.2.0",
							},
						},
					],
				},
				{
					calls: [
						{
							tool: "reply",
							args: {
								text: "The notes for 1.2.0 are in release-notes.md. — Juniper",
							},
						},
					],
				},
				{ text: "" },
			],
			expect: {
				state: "done",
				prompt: ["release-notes: Drafts the release notes for a version"],
				tools: ["load_skill", "bash", "reply"],
				skillsLoaded: ["release-notes"],
				toolResults: [
					{
						tool: "load_skill",
						includes: "draft.sh <version>",
						isError: false,
					},
					{ tool: "bash", includes: "drafted 1.2.0", isError: false },
				],
				boxRan: ["draft.sh 1.2.0"],
				files: { "release-notes.md": ["# Release 1.2.0"] },
				replies: ["release-notes.md"],
			},
		},
	],
};
