import { join } from "node:path";
import type { HostClient } from "@superset_sh/harness/embed";
import { AGENT_DIR } from "../definition/definition.ts";
import type { ReadAgentFile } from "../prompt/memory/memory.ts";

/** One of the Dev's files, by its path under the agent folder. */
export interface AgentFile {
	path: string;
	content: string;
}

/** `boxHostClient` passes `maxBytes` on to exec/v1, which refuses a larger file. */
export type AgentFilesHost = Pick<HostClient, "stat" | "readdir"> & {
	readFile(input: {
		path: string;
		maxBytes?: number;
	}): ReturnType<HostClient["readFile"]>;
};

/** exec/v1 reads a file whole or not at all, so a larger file is left out rather than read to be cut. */
export const LARGEST_AGENT_FILE_READ = 1024 * 1024;

/** A Dev's own skills read for a step; more are left out of its skill index. */
export const MAX_DEV_SKILL_FILES = 100;
export const AGENT_FILE_READS_AT_ONCE = 8;

type Entry = { name: string; isDirectory: boolean };

const byName = (a: Entry, b: Entry) => (a.name < b.name ? -1 : 1);

const hasCode = (error: unknown, code: string) =>
	error instanceof Error && "code" in error && error.code === code;

const isMissing = (error: unknown) => hasCode(error, "NOT_FOUND");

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
		const { base64 } = await host.readFile({
			path,
			maxBytes: LARGEST_AGENT_FILE_READ,
		});
		return Buffer.from(base64, "base64").subarray(0, maxBytes).toString("utf8");
	} catch (error) {
		if (isMissing(error)) return null;
		if (hasCode(error, "PAYLOAD_TOO_LARGE")) {
			console.warn(
				`[dev-runtime] ${path} is over ${LARGEST_AGENT_FILE_READ} bytes: left out of the prompt`,
			);
			return null;
		}
		throw error;
	}
}

async function inBatches<T, R>(
	items: T[],
	size: number,
	each: (item: T) => Promise<R>,
): Promise<R[]> {
	const out: R[] = [];
	for (let i = 0; i < items.length; i += size)
		out.push(...(await Promise.all(items.slice(i, i + size).map(each))));
	return out;
}

/**
 * The Dev's files a step's prompt reads, from its folder on the host: `AGENTS.md`, this chat's `rules/<chatId>.md`,
 * `memory/you.md` (unless `ownerNotes` is false) and up to MAX_DEV_SKILL_FILES `skills/<name>/SKILL.md`, each cut to
 * `maxBytes`. A file or folder that is not there is left out.
 */
export async function readAgentFiles(
	host: AgentFilesHost,
	opts: {
		agentDir?: string;
		chatId: string;
		maxBytes: number;
		ownerNotes?: boolean;
	},
): Promise<AgentFile[]> {
	const agentDir = opts.agentDir ?? AGENT_DIR;
	const skills = await list(host, join(agentDir, "skills"));
	const paths = [
		"AGENTS.md",
		`rules/${opts.chatId}.md`,
		...(opts.ownerNotes === false ? [] : ["memory/you.md"]),
		...skills
			.filter((entry) => entry.isDirectory)
			.slice(0, MAX_DEV_SKILL_FILES)
			.map((entry) => `skills/${entry.name}/SKILL.md`),
	];
	const read = await inBatches(
		paths,
		AGENT_FILE_READS_AT_ONCE,
		async (path) => {
			const content = await readText(host, join(agentDir, path), opts.maxBytes);
			return content === null ? [] : [{ path, content }];
		},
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
