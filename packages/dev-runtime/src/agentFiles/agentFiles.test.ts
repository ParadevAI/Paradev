import { describe, expect, test } from "bun:test";
import { ownerNotesPrompt } from "../prompt/memory/memory.ts";
import {
	type AgentFilesHost,
	agentFileReader,
	agentSkillFiles,
	LARGEST_AGENT_FILE_READ,
	readAgentFiles,
} from "./agentFiles.ts";

class NotFound extends Error {
	readonly code = "NOT_FOUND";
}

/** A host with only these files, by path under `/agent`, as exec/v1 answers for them. */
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
	"rules/old/chat-2.md": "in a folder",
	"rules/notes.txt": "not markdown",
	"memory/you.md": "- Mornings.",
	"skills/budget/SKILL.md": "budget",
	"skills/budget/notes.md": "not the skill file",
	"skills/draft/README.md": "a skill folder without SKILL.md",
	"notes/todo.md": "not a prompt file",
};

describe("the Dev's files", () => {
	test("are AGENTS.md, rules, memory and skills; nothing else is read", async () => {
		const host = folderHost(folder);
		const files = await readAgentFiles(host, { maxBytes: 1024 });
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

	test("are cut to maxBytes, and one too large to read whole is left out", async () => {
		const host = folderHost({
			"AGENTS.md": "abcdefgh",
			"memory/you.md": "x".repeat(LARGEST_AGENT_FILE_READ + 1),
		});
		expect(await readAgentFiles(host, { maxBytes: 3 })).toEqual([
			{ path: "AGENTS.md", content: "abc" },
		]);
		expect(host.reads).toEqual(["/agent/AGENTS.md"]);
	});

	test("are none when the folder is not there, and another error fails the read", async () => {
		expect(await readAgentFiles(folderHost({}), { maxBytes: 64 })).toEqual([]);
		const broken = folderHost(folder, {
			path: "/agent/rules",
			error: new Error("the box went away"),
		});
		await expect(readAgentFiles(broken, { maxBytes: 64 })).rejects.toThrow(
			"the box went away",
		);
	});

	test("the prompt reads AGENTS.md from them", async () => {
		const files = await readAgentFiles(folderHost(folder), { maxBytes: 1024 });
		const [section] = ownerNotesPrompt({
			agentDir: "/agent",
			identity: { kind: "personal", name: "Juniper", ownerName: "alice" },
			ownerOneToOne: false,
			read: agentFileReader(files),
		});
		expect(section).toContain("Track bills and rent.");
	});

	test("give the skill store only the skill files", async () => {
		const files = await readAgentFiles(folderHost(folder), { maxBytes: 1024 });
		expect(agentSkillFiles(files)).toEqual({
			"skills/budget/SKILL.md": "budget",
		});
	});
});
