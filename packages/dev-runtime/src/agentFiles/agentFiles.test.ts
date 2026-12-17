import { describe, expect, test } from "bun:test";
import { ownerNotesPrompt } from "../prompt/memory/memory.ts";
import { agentFileReader, agentFiles, agentSkillFiles } from "./agentFiles.ts";

const read = {
	"AGENTS.md": "Track bills and rent.",
	"rules/chat-1.md": "- Be short.",
	"memory/you.md": "- Mornings.",
	"skills/budget/SKILL.md": "budget",
	"rules/missing.md": null,
	"notes/todo.md": "not a prompt file",
};

describe("the Dev's files", () => {
	test("keep only the prompt's files that are there", () => {
		expect(agentFiles(read).map((file) => file.path)).toEqual([
			"AGENTS.md",
			"rules/chat-1.md",
			"memory/you.md",
			"skills/budget/SKILL.md",
		]);
	});

	test("the prompt reads AGENTS.md from them", () => {
		const [section] = ownerNotesPrompt({
			agentDir: "/agent",
			identity: { kind: "personal", name: "Juniper", ownerName: "alice" },
			ownerOneToOne: false,
			read: agentFileReader(agentFiles(read)),
		});
		expect(section).toContain("Track bills and rent.");
	});

	test("give the skill store only the skill files", () => {
		expect(agentSkillFiles(agentFiles(read))).toEqual({
			"skills/budget/SKILL.md": "budget",
		});
	});
});
