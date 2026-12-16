import { join } from "node:path";
import { ExecClientError } from "@superset/exec-server/client";
import type { BoxHost } from "../boxHost/boxHost.ts";
import { AGENT_DIR } from "../definition/definition.ts";
import type { ReadAgentFile } from "../prompt/memory/memory.ts";

/** One file of the database copy, by its path under the agent folder. */
export interface AgentFile {
	path: string;
	content: string;
	version: number;
}

/**
 * A file that differs from the copy. `version` is the copy's version it replaces, 0 for a new file;
 * `content` is null for a file the box no longer has.
 */
export interface AgentFileChange {
	path: string;
	content: string | null;
	version: number;
}

export type AgentFilesBox = Pick<BoxHost, "fsReadFile" | "fsReadDirectory">;

const NEW_FILE = 0;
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

const missing = (error: unknown) =>
	error instanceof ExecClientError && error.code === "NOT_FOUND";

async function readText(
	box: AgentFilesBox,
	path: string,
): Promise<string | null> {
	try {
		const { base64 } = await box.fsReadFile({ path });
		return Buffer.from(base64, "base64").toString("utf8");
	} catch (error) {
		if (missing(error)) return null;
		throw error;
	}
}

async function entries(box: AgentFilesBox, path: string) {
	try {
		return await box.fsReadDirectory({ path });
	} catch (error) {
		if (missing(error)) return [];
		throw error;
	}
}

async function boxFilePaths(
	box: AgentFilesBox,
	agentDir: string,
): Promise<string[]> {
	const [rules, memory, skills] = await Promise.all(
		["rules", "memory", "skills"].map((folder) =>
			entries(box, join(agentDir, folder)),
		),
	);
	return [
		"AGENTS.md",
		...(rules ?? [])
			.filter((entry) => !entry.isDirectory)
			.map((entry) => `rules/${entry.name}`),
		...(memory ?? [])
			.filter((entry) => !entry.isDirectory)
			.map((entry) => `memory/${entry.name}`),
		...(skills ?? [])
			.filter((entry) => entry.isDirectory)
			.map((entry) => `skills/${entry.name}/SKILL.md`),
	].filter(isAgentFile);
}

/**
 * Reads the Dev's files through the box host after a step that had the box up, and returns how they differ from the copy.
 * A box with no files, or without the copy's AGENTS.md, may have an unmounted Drive: that sync deletes nothing.
 */
export async function changedAgentFiles(input: {
	devId: string;
	box: AgentFilesBox;
	copy: AgentFile[];
	agentDir?: string;
	warn?: (line: string) => void;
}): Promise<AgentFileChange[]> {
	const agentDir = input.agentDir ?? AGENT_DIR;
	const paths = await boxFilePaths(input.box, agentDir);
	const read = await Promise.all(
		paths.map(async (path) => ({
			path,
			content: await readText(input.box, join(agentDir, path)),
		})),
	);
	const inBox = new Map(
		read.flatMap(({ path, content }) =>
			content === null ? [] : [[path, content] as const],
		),
	);
	const copied = new Map(input.copy.map((file) => [file.path, file]));
	const changes: AgentFileChange[] = [];
	for (const [path, content] of inBox) {
		const file = copied.get(path);
		if (file?.content === content) continue;
		changes.push({ path, content, version: file?.version ?? NEW_FILE });
	}
	const removed = input.copy.filter((file) => !inBox.has(file.path));
	if (removed.length === 0) return changes;
	const unmounted =
		inBox.size === 0 || (copied.has("AGENTS.md") && !inBox.has("AGENTS.md"));
	if (unmounted) {
		(input.warn ?? console.warn)(
			`[chats] Dev ${input.devId}: the box has ${inBox.size === 0 ? "no agent files" : "no AGENTS.md"} under ${agentDir}; nothing is deleted from the copy in this sync`,
		);
		return changes;
	}
	for (const file of removed)
		changes.push({ path: file.path, content: null, version: file.version });
	return changes;
}

/** The copy as the prompt reads files: by full path in the agent folder. */
export function copyReader(
	copy: AgentFile[],
	agentDir: string = AGENT_DIR,
): ReadAgentFile {
	const byPath = new Map(
		copy.map((file) => [join(agentDir, file.path), file.content]),
	);
	return (path) => byPath.get(path) ?? null;
}

/** The copy's skill files, by path under the agent folder, as the skill store takes them. */
export function copySkillFiles(copy: AgentFile[]): Record<string, string> {
	return Object.fromEntries(
		copy
			.filter((file) => file.path.startsWith("skills/"))
			.map((file) => [file.path, file.content]),
	);
}
