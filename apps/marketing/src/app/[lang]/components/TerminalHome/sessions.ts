import type { AgentId } from "../AgentLogo";
import type { SessionState } from "./components/AgentState";

export const TASK = "The CSV export drops the last row. Fix it.";

export interface SessionLine {
	id: string;
	mark?: string;
	indent?: 2;
	tone?: "dim" | "added" | "removed" | "asking";
	hideOnPhone?: true;
	text: string;
}

export interface FileChange {
	file: string;
	added: number;
	removed: number;
}

export interface Session {
	agent: AgentId;
	state: SessionState;
	lines: SessionLine[];
	diff: SessionLine[];
	changes: FileChange[];
}

const PROMPT = { id: "prompt", tone: "dim", text: TASK } as const;

const removed = (text: string): SessionLine => ({
	id: `removed ${text}`,
	indent: 2,
	tone: "removed",
	text,
});

const added = (text: string): SessionLine => ({
	id: `added ${text}`,
	indent: 2,
	tone: "added",
	text,
});

const CLAUDE_DIFF = [
	removed("12 - i < rows.length - 1"),
	added("12 + i < rows.length"),
];

const CODEX_DIFF = [
	removed("12 - for (let i = 0; i < rows.length - 1; i++) {"),
	added("12 + for (const row of rows) {"),
];

const OPENCODE_DIFF = [
	removed("12 - for (let i = 0; i < rows.length - 1; i++) {"),
	added("12 + const count = rows.length;"),
	added("13 + for (let i = 0; i < count; i++) {"),
];

export const CLAUDE_SESSION: Session = {
	agent: "claude",
	state: "idle",
	diff: CLAUDE_DIFF,
	changes: [
		{ file: "csv.ts", added: 1, removed: 1 },
		{ file: "csv.test.ts", added: 8, removed: 0 },
	],
	lines: [
		{ ...PROMPT, mark: ">" },
		{
			id: "read",
			mark: "●",
			hideOnPhone: true,
			text: "Read(src/export/csv.ts)",
		},
		{
			id: "cause",
			mark: "●",
			text: "The loop stops one row early. I fixed it and added a test.",
		},
		{
			id: "edit",
			mark: "●",
			hideOnPhone: true,
			text: "Update(src/export/csv.ts)",
		},
		...CLAUDE_DIFF,
		{
			id: "test",
			mark: "●",
			hideOnPhone: true,
			text: "Bash(bun test src/export)",
		},
		{
			id: "result",
			indent: 2,
			mark: "└",
			tone: "dim",
			text: "4 pass, 0 fail",
		},
	],
};

export const CODEX_SESSION: Session = {
	agent: "codex",
	state: "working",
	diff: CODEX_DIFF,
	changes: [
		{ file: "csv.ts", added: 1, removed: 1 },
		{ file: "csv.test.ts", added: 12, removed: 0 },
	],
	lines: [
		{ ...PROMPT, mark: "›" },
		{ id: "explored", mark: "•", hideOnPhone: true, text: "Explored" },
		{
			id: "files",
			indent: 2,
			mark: "└",
			tone: "dim",
			hideOnPhone: true,
			text: "Read csv.ts, csv.test.ts",
		},
		{ id: "edited", mark: "•", text: "Edited src/export/csv.ts (+1 -1)" },
		...CODEX_DIFF,
		{
			id: "running",
			mark: "•",
			hideOnPhone: true,
			text: "Running bun test src/export",
		},
		{
			id: "working",
			mark: "◦",
			tone: "dim",
			text: "Working (esc to interrupt)",
		},
	],
};

export const OPENCODE_SESSION: Session = {
	agent: "opencode",
	state: "blocked",
	diff: OPENCODE_DIFF,
	changes: [{ file: "csv.ts", added: 2, removed: 1 }],
	lines: [
		{ ...PROMPT, mark: "┃" },
		{
			id: "read",
			mark: "→",
			hideOnPhone: true,
			text: "Read src/export/csv.ts",
		},
		{
			id: "grep",
			mark: "✱",
			hideOnPhone: true,
			text: 'Grep "rows.length" (2 matches)',
		},
		{ id: "edit", mark: "←", text: "Edit src/export/csv.ts" },
	],
};

export const PERMISSION_LINES: SessionLine[] = [
	{ id: "permission", mark: "△", tone: "asking", text: "Permission required" },
	{ id: "command", indent: 2, text: "$ bun test src/export" },
];

export function totalChanges(changes: FileChange[]) {
	return changes.reduce(
		(total, { added, removed }) => ({
			added: total.added + added,
			removed: total.removed + removed,
		}),
		{ added: 0, removed: 0 },
	);
}
