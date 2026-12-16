import { db, dbWs } from "@superset/db/client";
import { chatsAgentFiles } from "@superset/db/schema";
import {
	type AgentFile,
	type AgentFileChange,
	type AgentFilesBox,
	changedAgentFiles,
} from "@superset/dev-runtime/agentFiles";
import { and, eq } from "drizzle-orm";

/** A change was made from an older version of the file than the copy has now; read the copy again. */
export class StaleAgentFile extends Error {
	constructor(readonly path: string) {
		super(`${path} changed in the copy since it was read`);
	}
}

const SYNC_ATTEMPTS = 3;

export async function readAgentFiles(agentId: string): Promise<AgentFile[]> {
	return db
		.select({
			path: chatsAgentFiles.path,
			content: chatsAgentFiles.content,
			version: chatsAgentFiles.version,
		})
		.from(chatsAgentFiles)
		.where(eq(chatsAgentFiles.agentId, agentId));
}

/** Saves all the changes or none: one made from an old version throws StaleAgentFile. */
export async function saveAgentFileChanges(
	agentId: string,
	changes: AgentFileChange[],
	now: () => Date = () => new Date(),
): Promise<void> {
	if (changes.length === 0) return;
	await dbWs.transaction(async (tx) => {
		for (const change of changes) {
			const row = and(
				eq(chatsAgentFiles.agentId, agentId),
				eq(chatsAgentFiles.path, change.path),
				eq(chatsAgentFiles.version, change.version),
			);
			const written =
				change.content === null
					? await tx
							.delete(chatsAgentFiles)
							.where(row)
							.returning({ path: chatsAgentFiles.path })
					: change.version === 0
						? await tx
								.insert(chatsAgentFiles)
								.values({
									agentId,
									path: change.path,
									content: change.content,
									version: 1,
									updatedAt: now(),
								})
								.onConflictDoNothing()
								.returning({ path: chatsAgentFiles.path })
						: await tx
								.update(chatsAgentFiles)
								.set({
									content: change.content,
									version: change.version + 1,
									updatedAt: now(),
								})
								.where(row)
								.returning({ path: chatsAgentFiles.path });
			if (written.length === 0) throw new StaleAgentFile(change.path);
		}
	});
}

/** After a step that had the box up: brings the copy up to the box's files, reading the copy again when it went stale. */
export async function syncAgentFiles(
	agentId: string,
	box: AgentFilesBox,
): Promise<void> {
	let warned = false;
	const warnOnce = (line: string) => {
		if (!warned) console.warn(line);
		warned = true;
	};
	for (let attempt = 1; ; attempt++) {
		const changes = await changedAgentFiles({
			devId: agentId,
			box,
			copy: await readAgentFiles(agentId),
			warn: warnOnce,
		});
		try {
			return await saveAgentFileChanges(agentId, changes);
		} catch (error) {
			if (!(error instanceof StaleAgentFile) || attempt >= SYNC_ATTEMPTS)
				throw error;
		}
	}
}
