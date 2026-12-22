import type { EvalCase } from "../evalCase/index.ts";
import { juniper } from "./utils/juniper/index.ts";
import { call, replyAndEnd } from "./utils/script/index.ts";

const SKILL_MD = `---
name: release-notes
description: Drafts the release notes for a version
---
Run \`~/.agents/skills/release-notes/draft.sh <version>\` from your folder. It writes release-notes.md.`;

export const helperSkillScript: EvalCase = {
	name: "a helper loads the Dev's skill and runs its script with bash in its folder",
	dev: juniper({
		files: {
			"skills/release-notes/SKILL.md": SKILL_MD,
			"skills/release-notes/draft.sh": {
				text: '#!/bin/sh\nprintf "# Release %s\\n" "$1" > release-notes.md\necho "drafted $1 in $(pwd)"\n',
				executable: true,
			},
		},
	}),
	turns: [
		{
			says: "Have someone draft the release notes for 1.2.0.",
			model: [
				call("agent", {
					description: "release notes",
					prompt: "Draft the release notes for 1.2.0.",
					subagent_type: "writer",
					name: "notes",
				}),
				...replyAndEnd("A helper is drafting them. — Juniper"),
			],
			helpers: [
				{
					calls: [{ tool: "load_skill", args: { name: "release-notes" } }],
					sees: ["release-notes: Drafts the release notes for a version"],
				},
				{
					calls: [
						{
							tool: "bash",
							args: {
								command: "~/.agents/skills/release-notes/draft.sh 1.2.0",
							},
						},
					],
					sees: ["draft.sh <version>"],
				},
				{
					text: "Drafted release-notes.md in my folder.",
					sees: ["drafted 1.2.0 in", "dev-agents"],
				},
			],
			expect: {
				state: "done",
				tools: ["agent", "reply"],
				boxRan: ["draft.sh 1.2.0"],
				helperSaw: ["Task: Draft the release notes for 1.2.0."],
			},
		},
		{
			says: "",
			notice: true,
			model: replyAndEnd("The notes for 1.2.0 are drafted. — Juniper"),
			expect: {
				state: "done",
				input: ["<result>Drafted release-notes.md in my folder.</result>"],
				replies: ["drafted"],
			},
		},
	],
};
