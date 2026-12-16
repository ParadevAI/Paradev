import { describe, expect, test } from "bun:test";
import { ExecClientError } from "@superset/exec-server/client";
import { ownerNotesPrompt } from "../prompt/memory/memory.ts";
import {
	type AgentFile,
	type AgentFilesBox,
	changedAgentFiles,
	copyReader,
	copySkillFiles,
} from "./agentFiles.ts";

function fakeBox(files: Record<string, string>) {
	const calls: string[] = [];
	const notFound = (method: string) =>
		new ExecClientError(method, 404, "NOT_FOUND", "no such file");
	const box: AgentFilesBox = {
		async fsReadFile({ path }) {
			calls.push(path);
			const content = files[path];
			if (content === undefined) throw notFound("fs/readFile");
			return {
				base64: Buffer.from(content).toString("base64"),
				size: content.length,
			};
		},
		async fsReadDirectory({ path }) {
			calls.push(path);
			const names = new Map<string, boolean>();
			for (const file of Object.keys(files)) {
				if (!file.startsWith(`${path}/`)) continue;
				const [name, ...rest] = file.slice(path.length + 1).split("/");
				if (name) names.set(name, rest.length > 0);
			}
			if (names.size === 0) throw notFound("fs/readDirectory");
			return [...names].map(([name, isDirectory]) => ({ name, isDirectory }));
		},
	};
	return { box, calls };
}

const copy: AgentFile[] = [
	{ path: "AGENTS.md", content: "Track bills.", version: 3 },
	{ path: "rules/chat-1.md", content: "- Be short.", version: 1 },
	{ path: "memory/you.md", content: "- Mornings.", version: 2 },
];

describe("changedAgentFiles", () => {
	test("returns the edited, new and removed files, with the version each replaces", async () => {
		const { box } = fakeBox({
			"/agent/AGENTS.md": "Track bills and rent.",
			"/agent/rules/chat-1.md": "- Be short.",
			"/agent/rules/chat-2.md": "- Euros.",
			"/agent/rules/notes.txt": "not a rule",
			"/agent/skills/budget/SKILL.md": "---\nname: budget\n---\n",
			"/agent/skills/budget/run.sh": "echo",
			"/agent/mcp.json": "{}",
		});
		expect(await changedAgentFiles({ box, copy })).toEqual([
			{ path: "AGENTS.md", content: "Track bills and rent.", version: 3 },
			{ path: "rules/chat-2.md", content: "- Euros.", version: 0 },
			{
				path: "skills/budget/SKILL.md",
				content: "---\nname: budget\n---\n",
				version: 0,
			},
			{ path: "memory/you.md", content: null, version: 2 },
		]);
	});
});

describe("the copy", () => {
	test("the prompt reads AGENTS.md from the copy", () => {
		const edited = copy.map((file) =>
			file.path === "AGENTS.md"
				? { ...file, content: "Track bills and rent.", version: 4 }
				: file,
		);
		const [section] = ownerNotesPrompt({
			agentDir: "/agent",
			identity: { kind: "personal", name: "Juniper", ownerName: "alice" },
			ownerOneToOne: false,
			read: copyReader(edited),
		});
		expect(section).toContain("Track bills and rent.");
	});

	test("gives the skill store only the skill files", () => {
		expect(
			copySkillFiles([
				...copy,
				{ path: "skills/budget/SKILL.md", content: "budget", version: 1 },
			]),
		).toEqual({ "skills/budget/SKILL.md": "budget" });
	});
});
