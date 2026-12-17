import { join } from "node:path";
import { AGENT_DIR } from "../definition/definition.ts";
import type { ReadAgentFile } from "../prompt/memory/memory.ts";

/** The Dev's files a prompt reads, by path under the agent folder; `*` matches within one name. */
export const AGENT_FILE_PATTERNS = [
	"AGENTS.md",
	"rules/*.md",
	"memory/*.md",
	"skills/*/SKILL.md",
];

/** One of the Dev's files, by its path under the agent folder. */
export interface AgentFile {
	path: string;
	content: string;
}

const MARKDOWN = /^[^/]+\.md$/;

export function isAgentFile(path: string): boolean {
	const parts = path.split("/");
	if (parts.length === 1) return path === "AGENTS.md";
	if (parts.length === 2)
		return (
			(parts[0] === "rules" || parts[0] === "memory") &&
			MARKDOWN.test(parts[1] ?? "")
		);
	return parts.length === 3 && parts[0] === "skills" && parts[2] === "SKILL.md";
}

/** The Dev's files among what a read of its folder found: by path, null for one that is not there. */
export function agentFiles(read: Record<string, string | null>): AgentFile[] {
	return Object.entries(read).flatMap(([path, content]) =>
		content !== null && isAgentFile(path) ? [{ path, content }] : [],
	);
}

/** The files as the prompt reads them: by full path in the agent folder. */
export function agentFileReader(
	files: AgentFile[],
	agentDir: string = AGENT_DIR,
): ReadAgentFile {
	const byPath = new Map(
		files.map((file) => [join(agentDir, file.path), file.content]),
	);
	return (path) => byPath.get(path) ?? null;
}

/** The skill files, by path under the agent folder, as the skill store takes them. */
export function agentSkillFiles(files: AgentFile[]): Record<string, string> {
	return Object.fromEntries(
		files
			.filter((file) => file.path.startsWith("skills/"))
			.map((file) => [file.path, file.content]),
	);
}
