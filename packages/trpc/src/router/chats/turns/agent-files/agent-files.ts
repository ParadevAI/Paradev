import { db, type dbWs } from "@superset/db/client";
import {
	chatsAgentFiles,
	chatsAgents,
	chatsHelpers,
	chatsJobs,
	chatsSessions,
	chatsTurns,
} from "@superset/db/schema";
import {
	type AgentFile,
	readAgentFiles,
} from "@superset/dev-runtime/agentFiles";
import type { BoxClient } from "@superset/dev-runtime/boxClient";
import {
	and,
	eq,
	exists,
	inArray,
	isNotNull,
	lt,
	or,
	type SQL,
	sql,
} from "drizzle-orm";
import { devBoxClient } from "../box-exec";
import type { TurnDeps } from "../engine";
import { OWNER_NOTES_FILE } from "../owner-notes";

type Transaction = Parameters<Parameters<typeof dbWs.transaction>[0]>[0];

/** As much of one of the Dev's files as a prompt takes. */
export const AGENT_FILE_MAX_BYTES = 64 * 1024;
/** A larger set of files is neither copied nor given to a turn's next step: it is read from the box. */
export const AGENT_FILES_KEPT_MAX_BYTES = 1024 * 1024;

const rulesOf = (groupId: string) => `rules/${groupId}.md`;

/** The files of the Dev's folder that a turn in this chat reads, from their copy; null when there is no copy. */
export async function copiedAgentFiles(
	agentId: string,
	groupId: string,
): Promise<AgentFile[] | null> {
	const [row] = await db
		.select({ files: chatsAgentFiles.files })
		.from(chatsAgentFiles)
		.where(eq(chatsAgentFiles.agentId, agentId));
	if (!row?.files) return null;
	return Object.entries(row.files)
		.filter(([path]) => !path.startsWith("rules/") || path === rulesOf(groupId))
		.map(([path, content]) => ({ path, content }));
}

async function storeCopy(
	database: typeof db | Transaction,
	agentId: string,
	files: Record<string, string> | null,
	readAt: SQL,
) {
	await database
		.insert(chatsAgentFiles)
		.values({ agentId, files, readAt })
		.onConflictDoUpdate({
			target: chatsAgentFiles.agentId,
			set: { files, readAt },
			setWhere: lt(chatsAgentFiles.readAt, readAt),
		});
}

/** Call it before anything that may write to the Dev's folder runs in its box: the copy is not true from here on. */
export const dropAgentFilesCopy = (agentId: string) =>
	storeCopy(db, agentId, null, sql`now()`);

/** The same for a turn of the in-box loop, whose Dev has a copy only if a function turn ran before. */
export async function dropExistingAgentFilesCopy(agentId: string) {
	await db
		.update(chatsAgentFiles)
		.set({ files: null, readAt: sql`now()` })
		.where(
			and(
				eq(chatsAgentFiles.agentId, agentId),
				isNotNull(chatsAgentFiles.files),
			),
		);
}

/** A chat is gone, or these Devs left it: its rules leave their copies, as they leave their folders. */
export async function forgetCopiedRules(agentIds: string[], groupId: string) {
	if (agentIds.length === 0) return;
	await db
		.update(chatsAgentFiles)
		.set({ files: sql`${chatsAgentFiles.files} - ${rulesOf(groupId)}::text` })
		.where(
			and(
				inArray(chatsAgentFiles.agentId, agentIds),
				isNotNull(chatsAgentFiles.files),
			),
		);
}

/** Whether a turn, a command, a monitor or a helper of the Dev may write to its folder now. */
const boxInUse = (agentId: string) =>
	or(
		exists(
			db
				.select({ id: chatsTurns.id })
				.from(chatsTurns)
				.where(
					and(
						eq(chatsTurns.agentId, agentId),
						eq(chatsTurns.status, "running"),
						isNotNull(chatsTurns.boxId),
					),
				),
		),
		exists(
			db
				.select({ id: chatsJobs.id })
				.from(chatsJobs)
				.where(
					and(eq(chatsJobs.agentId, agentId), eq(chatsJobs.status, "running")),
				),
		),
		exists(
			db
				.select({ id: chatsHelpers.sessionId })
				.from(chatsHelpers)
				.innerJoin(chatsSessions, eq(chatsSessions.id, chatsHelpers.sessionId))
				.where(
					and(
						eq(chatsSessions.agentId, agentId),
						eq(chatsHelpers.status, "running"),
					),
				),
		),
	);

const isSmall = (files: AgentFile[]) =>
	files.reduce((sum, file) => sum + Buffer.byteLength(file.content), 0) <=
	AGENT_FILES_KEPT_MAX_BYTES;

/**
 * The files a turn's step reads: from their copy, else with one call to the
 * box, which starts it. `ownerNotes`: also the notes that are still only in
 * the folder, which the copy never has.
 */
export async function turnAgentFiles(
	box: Pick<BoxClient, "agentFiles">,
	{ agentId, groupId }: { agentId: string; groupId: string },
	ownerNotes: Promise<boolean> | boolean,
): Promise<AgentFile[]> {
	const [copy, withNotes] = await Promise.all([
		copiedAgentFiles(agentId, groupId),
		ownerNotes,
	]);
	if (copy && !withNotes) return copy;
	return readAgentFiles(box, {
		chatId: groupId,
		maxBytes: AGENT_FILE_MAX_BYTES,
		ownerNotes: withNotes,
	});
}

/** What a step gives the turn's next step, so that one does not read the files again. Its first step stored the owner's notes. */
export const filesForNextStep = (
	files: AgentFile[],
): { files?: AgentFile[] } => {
	const kept = files.filter((file) => file.path !== OWNER_NOTES_FILE);
	return isSmall(kept) ? { files: kept } : {};
};

/** The copy as the box has the files; null when it cannot be kept: too large, or with a character Postgres refuses. */
function copyOf(files: AgentFile[]): Record<string, string> | null {
	if (!isSmall(files)) return null;
	if (files.some((file) => file.content.includes("\0"))) return null;
	return Object.fromEntries(files.map((file) => [file.path, file.content]));
}

async function readBox(
	deps: Pick<TurnDeps, "boxes" | "boxApiUrl">,
	agentId: string,
) {
	return copyOf(
		await readAgentFiles(
			devBoxClient(deps, agentId, async () => {}),
			{ maxBytes: AGENT_FILE_MAX_BYTES, ownerNotes: false },
		),
	);
}

/**
 * After a turn, with the box up: copies the Dev's files when there is no copy
 * and nothing uses the box. While something does, the last one to end copies
 * them. A copy still there means that nothing used the box since.
 */
export async function copyAgentFiles(
	deps: Pick<TurnDeps, "boxes" | "boxApiUrl">,
	agentId: string,
): Promise<void> {
	// The database's clock, read with what is in use: a use that begins later drops the copy at a later time.
	const [due] = await db
		.select({ at: sql<string>`now()::text` })
		.from(chatsAgents)
		.leftJoin(chatsAgentFiles, eq(chatsAgentFiles.agentId, chatsAgents.id))
		.where(
			and(
				eq(chatsAgents.id, agentId),
				sql`${chatsAgentFiles.files} is null`,
				sql`not ${boxInUse(agentId)}`,
			),
		);
	if (!due) return;
	const files = await readBox(deps, agentId);
	await storeCopy(db, agentId, files, sql`${due.at}::timestamptz`);
}

/**
 * Before an idle box is stopped, under the Dev's row lock: copies the files
 * again, as a process that a command left behind may have changed them. Only
 * for a Dev that has function turns. A box that does not answer leaves no copy.
 */
export async function copyAgentFilesBeforeStop(
	deps: Pick<TurnDeps, "boxes" | "boxApiUrl">,
	tx: Transaction,
	agentId: string,
): Promise<void> {
	const [row] = await tx
		.select({ agentId: chatsAgentFiles.agentId })
		.from(chatsAgentFiles)
		.where(eq(chatsAgentFiles.agentId, agentId))
		.limit(1);
	if (!row) return;
	const files = await readBox(deps, agentId).catch((error: unknown) => {
		console.error(`[chats] the files of ${agentId} were not copied:`, error);
		return null;
	});
	await storeCopy(tx, agentId, files, sql`now()`);
}
