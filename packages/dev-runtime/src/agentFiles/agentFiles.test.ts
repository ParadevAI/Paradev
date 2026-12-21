import { describe, expect, test } from "bun:test";
import { ownerNotesPrompt } from "../prompt/memory/memory.ts";
import {
	AGENT_FILE_READS_AT_ONCE,
	type AgentFilesHost,
	agentFileReader,
	agentSkillFiles,
	LARGEST_AGENT_FILE_READ,
	MAX_DEV_SKILL_FILES,
	readAgentFiles,
} from "./agentFiles.ts";

class NotFound extends Error {
	readonly code = "NOT_FOUND";
}

/** A host with only these files, by path under `/agent`, as the box client answers for them. */
function folderHost(
	files: Record<string, string>,
	fail?: { path: string; error: Error },
): AgentFilesHost & { reads: string[] } {
	const tree = new Map(
		Object.entries(files).map(([path, content]) => [`/agent/${path}`, content]),
	);
	const isDir = (path: string) =>
		[...tree.keys()].some((key) => key.startsWith(`${path}/`));
	const reads: string[] = [];
	return {
		reads,
		async readdir({ path }) {
			if (path === fail?.path) throw fail.error;
			if (!isDir(path)) throw new NotFound(path);
			const names = new Map<string, boolean>();
			for (const key of tree.keys()) {
				if (!key.startsWith(`${path}/`)) continue;
				const [name = "", ...rest] = key.slice(path.length + 1).split("/");
				names.set(name, rest.length > 0);
			}
			return [...names].map(([name, isDirectory]) => ({ name, isDirectory }));
		},
		async stat({ path }) {
			const content = tree.get(path);
			if (content === undefined)
				return isDir(path)
					? {
							exists: true,
							isFile: false,
							isDirectory: true,
							size: 0,
							mtimeMs: 0,
						}
					: { exists: false };
			return {
				exists: true,
				isFile: true,
				isDirectory: false,
				size: Buffer.byteLength(content),
				mtimeMs: 0,
			};
		},
		async readFile({ path }) {
			reads.push(path);
			const content = tree.get(path);
			if (content === undefined) throw new NotFound(path);
			return {
				base64: Buffer.from(content).toString("base64"),
				size: Buffer.byteLength(content),
			};
		},
	};
}

const folder = {
	"AGENTS.md": "Track bills and rent.",
	"rules/chat-1.md": "- Be short.",
	"rules/chat-2.md": "another chat's rules",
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
	test("are AGENTS.md, this chat's rules, memory/you.md and skills; nothing else is read", async () => {
		const host = folderHost(folder);
		const files = await readAgentFiles(host, {
			chatId: "chat-1",
			maxBytes: 1024,
		});
		expect(files).toEqual([
			{ path: "AGENTS.md", content: "Track bills and rent." },
			{ path: "rules/chat-1.md", content: "- Be short." },
			{ path: "memory/you.md", content: "- Mornings." },
			{ path: "skills/budget/SKILL.md", content: "budget" },
		]);
		expect(host.reads.sort()).toEqual([
			"/agent/AGENTS.md",
			"/agent/memory/you.md",
			"/agent/rules/chat-1.md",
			"/agent/skills/budget/SKILL.md",
		]);
	});

	test("leave memory/you.md unread once the owner's notes are stored", async () => {
		const host = folderHost(folder);
		await readAgentFiles(host, {
			chatId: "chat-1",
			maxBytes: 1024,
			ownerNotes: false,
		});
		expect(host.reads).not.toContain("/agent/memory/you.md");
	});

	test("are at most MAX_DEV_SKILL_FILES skill files, read a few at a time", async () => {
		const skills = Object.fromEntries(
			Array.from({ length: MAX_DEV_SKILL_FILES + 5 }, (_, i) => [
				`skills/s${String(i).padStart(4, "0")}/SKILL.md`,
				"skill",
			]),
		);
		const host = folderHost(skills);
		let open = 0;
		let most = 0;
		const read = host.readFile;
		host.readFile = async (input) => {
			most = Math.max(most, ++open);
			await Promise.resolve();
			open--;
			return read(input);
		};
		const files = await readAgentFiles(host, {
			chatId: "chat-1",
			maxBytes: 64,
		});
		expect(files).toHaveLength(MAX_DEV_SKILL_FILES);
		expect(most).toBeLessThanOrEqual(AGENT_FILE_READS_AT_ONCE);
	});

	test("asks the box to refuse a file over the largest read, and leaves it out", async () => {
		const host = folderHost({ "AGENTS.md": "grew after stat" });
		const asked: (number | undefined)[] = [];
		host.readFile = async ({ maxBytes }) => {
			asked.push(maxBytes);
			throw Object.assign(new Error("too large"), {
				code: "PAYLOAD_TOO_LARGE",
			});
		};
		expect(
			await readAgentFiles(host, { chatId: "chat-1", maxBytes: 64 }),
		).toEqual([]);
		expect(asked).toEqual([LARGEST_AGENT_FILE_READ]);
	});

	test("are cut to maxBytes, and one too large to read whole is left out", async () => {
		const host = folderHost({
			"AGENTS.md": "abcdefgh",
			"memory/you.md": "x".repeat(LARGEST_AGENT_FILE_READ + 1),
		});
		expect(
			await readAgentFiles(host, { chatId: "chat-1", maxBytes: 3 }),
		).toEqual([{ path: "AGENTS.md", content: "abc" }]);
		expect(host.reads).toEqual(["/agent/AGENTS.md"]);
	});

	test("are none when the folder is not there, and another error fails the read", async () => {
		expect(
			await readAgentFiles(folderHost({}), { chatId: "chat-1", maxBytes: 64 }),
		).toEqual([]);
		const broken = folderHost(folder, {
			path: "/agent/skills",
			error: new Error("the box went away"),
		});
		await expect(
			readAgentFiles(broken, { chatId: "chat-1", maxBytes: 64 }),
		).rejects.toThrow("the box went away");
	});

	test("the prompt reads AGENTS.md from them", async () => {
		const files = await readAgentFiles(folderHost(folder), {
			chatId: "chat-1",
			maxBytes: 1024,
		});
		const [section] = ownerNotesPrompt({
			agentDir: "/agent",
			identity: { kind: "personal", name: "Juniper", ownerName: "alice" },
			ownerOneToOne: false,
			read: agentFileReader(files),
		});
		expect(section).toContain("Track bills and rent.");
	});

	test("give the skill store only the skill files", async () => {
		const files = await readAgentFiles(folderHost(folder), {
			chatId: "chat-1",
			maxBytes: 1024,
		});
		expect(agentSkillFiles(files)).toEqual({
			"skills/budget/SKILL.md": "budget",
		});
	});
});
