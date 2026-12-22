import { join } from "node:path";
import type { BoxClient } from "../boxClient/index.ts";
import { AGENT_DIR } from "../definition/definition.ts";
import type { ReadAgentFile } from "../prompt/memory/memory.ts";

/** One of the Dev's files, by its path under the agent folder. */
export interface AgentFile {
	path: string;
	content: string;
}

/** A larger file is left out of the prompt rather than read to be cut. */
export const LARGEST_AGENT_FILE_READ = 1024 * 1024;

/** A Dev's own skills read for a turn; more are left out of its skill index. */
export const MAX_DEV_SKILL_FILES = 100;

/**
 * The files a turn's prompt is made of, from the Dev's folder, with one call to the box: `AGENTS.md`, the rules of
 * `chatId` (of every chat without it), `memory/you.md` (unless `ownerNotes` is false) and up to MAX_DEV_SKILL_FILES
 * `skills/<name>/SKILL.md`, each cut to `maxBytes`. A file or folder that is not there is left out.
 */
export async function readAgentFiles(
	box: Pick<BoxClient, "agentFiles">,
	opts: {
		agentDir?: string;
		chatId?: string;
		maxBytes: number;
		ownerNotes?: boolean;
	},
): Promise<AgentFile[]> {
	const { files, tooLarge } = await box.agentFiles({
		...(opts.agentDir ? { agentDir: opts.agentDir } : {}),
		...(opts.chatId ? { chatId: opts.chatId } : {}),
		ownerNotes: opts.ownerNotes ?? true,
		maxBytes: opts.maxBytes,
		largest: LARGEST_AGENT_FILE_READ,
		maxSkills: MAX_DEV_SKILL_FILES,
	});
	for (const { path, size } of tooLarge)
		console.warn(
			`[dev-runtime] ${path} is ${size} bytes, over ${LARGEST_AGENT_FILE_READ}: left out of the prompt`,
		);
	return files;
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
