import { db } from "@superset/db/client";
import { chatsMessages, chatsThreads } from "@superset/db/schema";
import { and, eq, isNotNull } from "drizzle-orm";
import { detachAll, reapOrphanFiles } from "../../../lib/files";
import { endThreadWork } from "../turns/cleanup";
import { endTurnsInThread, type TurnDeps } from "../turns/engine";
import { findTaskThread } from "./task-thread";

/** A deleted task's thread goes with all that is in it: its turns end first, while their rows are there. */
export async function dropTaskThread(deps: TurnDeps | null, taskId: string) {
	const thread = await findTaskThread(taskId);
	if (!thread) return;
	if (deps) await endTurnsInThread(deps, thread.id);
	const deleteLogs = deps ? await endThreadWork(deps, thread.id) : null;
	const shared = await db
		.select({ id: chatsMessages.id })
		.from(chatsMessages)
		.where(
			and(
				eq(chatsMessages.threadId, thread.id),
				isNotNull(chatsMessages.fileId),
			),
		);
	const fileIds = await detachAll({
		parentKind: "chats_message",
		parentIds: shared.map((message) => message.id),
	});
	await db.delete(chatsThreads).where(eq(chatsThreads.id, thread.id));
	await Promise.all([deleteLogs?.(), reapOrphanFiles(fileIds)]);
}
