import { describe, expect, test } from "bun:test";
import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createBoxClient } from "../boxClient/index.ts";
import { localBox } from "../localBox/index.ts";
import { ownerNotesPrompt } from "../prompt/memory/memory.ts";
import {
	agentFileReader,
	agentSkillFiles,
	LARGEST_AGENT_FILE_READ,
	MAX_DEV_SKILL_FILES,
	readAgentFiles,
} from "./agentFiles.ts";

/** A box whose agent folder has only these files, and the calls made to it. */
function folderBox(files: Record<string, string>) {
	const box = localBox();
	for (const [path, content] of Object.entries(files)) {
		const full = join(box.dirs.agent, path);
		mkdirSync(dirname(full), { recursive: true });
		writeFileSync(full, content);
	}
	const calls: string[] = [];
	const client = createBoxClient({
		box: async () => ({
			...box.commands,
			run: (input) => {
				calls.push("run");
				return box.commands.run(input);
			},
			readFile: (path) => {
				calls.push("readFile");
				return box.commands.readFile(path);
			},
		}),
	});
	return { box, client, calls };
}

const folder = {
	"AGENTS.md": "Track bills and rent.",
	"rules/chat-1.md": "- Be short.",
	"rules/chat-2.md": "- Another chat's rules.",
	"memory/2026-12.md": "a note the prompt does not use",
	"rules/old/chat-2.md": "in a folder",
	"rules/notes.txt": "not markdown",
	"memory/you.md": "- Mornings.",
	"skills/budget/SKILL.md": "budget",
	"skills/budget/notes.md": "not the skill file",
	"skills/draft/README.md": "a skill folder without SKILL.md",
	"notes/todo.md": "not a prompt file",
};

describe("the Dev's files", () => {
	test("are AGENTS.md, this chat's rules, memory/you.md and skills, read with one call to the box", async () => {
		const { client, calls } = folderBox(folder);
		const files = await readAgentFiles(client, {
			chatId: "chat-1",
			maxBytes: 1024,
		});
		expect(files).toEqual([
			{ path: "AGENTS.md", content: "Track bills and rent." },
			{ path: "rules/chat-1.md", content: "- Be short." },
			{ path: "memory/you.md", content: "- Mornings." },
			{ path: "skills/budget/SKILL.md", content: "budget" },
		]);
		expect(calls).toEqual(["run"]);
	});

	test("leave memory/you.md out once the owner's notes are stored, and with no chat hold every chat's rules", async () => {
		const files = await readAgentFiles(folderBox(folder).client, {
			maxBytes: 1024,
			ownerNotes: false,
		});
		expect(files.map((file) => file.path)).toEqual([
			"AGENTS.md",
			"rules/chat-1.md",
			"rules/chat-2.md",
			"skills/budget/SKILL.md",
		]);
	});

	test("are at most MAX_DEV_SKILL_FILES skill files", async () => {
		const skills = Object.fromEntries(
			Array.from({ length: MAX_DEV_SKILL_FILES + 5 }, (_, i) => [
				`skills/s${String(i).padStart(4, "0")}/SKILL.md`,
				"skill",
			]),
		);
		const files = await readAgentFiles(folderBox(skills).client, {
			chatId: "chat-1",
			maxBytes: 64,
		});
		expect(files).toHaveLength(MAX_DEV_SKILL_FILES);
	});

	test("include a skill the Dev linked into its folder", async () => {
		const { box, client } = folderBox({ "shared/plan/SKILL.md": "plan" });
		mkdirSync(join(box.dirs.agent, "skills"));
		symlinkSync(
			join(box.dirs.agent, "shared/plan"),
			join(box.dirs.agent, "skills/plan"),
		);
		expect(
			await readAgentFiles(client, { chatId: "chat-1", maxBytes: 64 }),
		).toEqual([{ path: "skills/plan/SKILL.md", content: "plan" }]);
	});

	test("are cut to maxBytes, and one over the largest read is left out", async () => {
		const { client } = folderBox({
			"AGENTS.md": "abcdefgh",
			"memory/you.md": "x".repeat(LARGEST_AGENT_FILE_READ + 1),
		});
		expect(
			await readAgentFiles(client, { chatId: "chat-1", maxBytes: 3 }),
		).toEqual([{ path: "AGENTS.md", content: "abc" }]);
	});

	test("are none when the folder is empty, and a box that is down fails the read", async () => {
		const { box, client } = folderBox({});
		expect(
			await readAgentFiles(client, { chatId: "chat-1", maxBytes: 64 }),
		).toEqual([]);
		box.up = false;
		await expect(
			readAgentFiles(client, { chatId: "chat-1", maxBytes: 64 }),
		).rejects.toThrow("the box is not running");
	});

	test("the prompt reads AGENTS.md from them", () => {
		const [section] = ownerNotesPrompt({
			agentDir: "/agent",
			identity: { kind: "personal", name: "Juniper", ownerName: "alice" },
			ownerOneToOne: false,
			read: agentFileReader([
				{ path: "AGENTS.md", content: "Track bills and rent." },
			]),
		});
		expect(section).toContain("Track bills and rent.");
	});

	test("give the skill store only the skill files", () => {
		expect(
			agentSkillFiles([
				{ path: "AGENTS.md", content: "Track bills and rent." },
				{ path: "skills/budget/SKILL.md", content: "budget" },
			]),
		).toEqual({ "skills/budget/SKILL.md": "budget" });
	});
});
