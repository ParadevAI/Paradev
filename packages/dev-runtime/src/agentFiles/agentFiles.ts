import { join } from "node:path";
import type { HostClient } from "@superset_sh/harness/embed";
import { AGENT_DIR } from "../definition/definition.ts";
import type { ReadAgentFile } from "../prompt/memory/memory.ts";

/** One of the Dev's files, by its path under the agent folder. */
export interface AgentFile {
	path: string;
	content: string;
}

export type AgentFilesHost = Pick<HostClient, "stat" | "readFile" | "readdir">;

/** exec/v1 reads a file whole or not at all, so a larger file is left out rather than read to be cut. */
export const LARGEST_AGENT_FILE_READ = 1024 * 1024;

type Entry = { name: string; isDirectory: boolean };

const MARKDOWN = /^.+\.md$/;

const byName = (a: Entry, b: Entry) => (a.name < b.name ? -1 : 1);

function isMissing(error: unknown): boolean {
	return (
		error instanceof Error && "code" in error && error.code === "NOT_FOUND"
	);
}

async function list(host: AgentFilesHost, path: string): Promise<Entry[]> {
	try {
		return (await host.readdir({ path })).sort(byName);
	} catch (error) {
		if (isMissing(error)) return [];
		throw error;
	}
}

async function readText(
	host: AgentFilesHost,
	path: string,
	maxBytes: number,
): Promise<string | null> {
	const info = await host.stat({ path });
	if (!info.exists || !info.isFile) return null;
	if (info.size > LARGEST_AGENT_FILE_READ) {
		console.warn(
			`[dev-runtime] ${path} is ${info.size} bytes, over ${LARGEST_AGENT_FILE_READ}: left out of the prompt`,
		);
		return null;
	}
	try {
		const { base64 } = await host.readFile({ path });
		return Buffer.from(base64, "base64").subarray(0, maxBytes).toString("utf8");
	} catch (error) {
		if (isMissing(error)) return null;
		throw error;
	}
}

/**
 * The Dev's files a prompt reads, from its folder on the host: `AGENTS.md`, `rules/<name>.md`, `memory/<name>.md`
 * and `skills/<name>/SKILL.md`, each cut to `maxBytes`. A file or folder that is not there is left out.
 */
export async function readAgentFiles(
	host: AgentFilesHost,
	opts: { agentDir?: string; maxBytes: number },
): Promise<AgentFile[]> {
	const agentDir = opts.agentDir ?? AGENT_DIR;
	const top = await list(host, agentDir);
	const has = (name: string, isDirectory: boolean) =>
		top.some(
			(entry) => entry.name === name && entry.isDirectory === isDirectory,
		);
	const inFolder = (name: string) =>
		has(name, true) ? list(host, join(agentDir, name)) : Promise.resolve([]);
	const [rules, memory, skills] = await Promise.all(
		["rules", "memory", "skills"].map(inFolder),
	);
	const markdown = (folder: string, entries: Entry[] = []) =>
		entries
			.filter((entry) => !entry.isDirectory && MARKDOWN.test(entry.name))
			.map((entry) => `${folder}/${entry.name}`);
	const paths = [
		...(has("AGENTS.md", false) ? ["AGENTS.md"] : []),
		...markdown("rules", rules),
		...markdown("memory", memory),
		...(skills ?? [])
			.filter((entry) => entry.isDirectory)
			.map((entry) => `skills/${entry.name}/SKILL.md`),
	];
	const read = await Promise.all(
		paths.map(async (path) => {
			const content = await readText(host, join(agentDir, path), opts.maxBytes);
			return content === null ? [] : [{ path, content }];
		}),
	);
	return read.flat();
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
