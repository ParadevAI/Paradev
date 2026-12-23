import type { dbWs } from "@superset/db/client";
import { chatsThreads } from "@superset/db/schema";
import { and, eq } from "drizzle-orm";
import { lastActiveNow, type ThreadRow } from "./threads";

type Tx = Parameters<Parameters<typeof dbWs.transaction>[0]>[0];

/**
 * The thread an automation's event goes to: the one its trigger has in the chat for the thing the event is about, or a
 * new one. Two events that open it at once both get the one row the unique index lets in.
 */
export async function threadForEvent(
	tx: Tx,
	input: {
		groupId: string;
		agentId: string;
		automationId: string;
		runId: string;
		/** What the event is about (`threadKey`); null for one that stands alone. */
		key: string | null;
		title: string;
	},
): Promise<{ thread: ThreadRow; isNew: boolean }> {
	const { groupId, agentId, automationId, runId, key, title } = input;
	const [made] = await tx
		.insert(chatsThreads)
		.values({
			groupId,
			agentId,
			automationId,
			automationRunId: runId,
			resourceKey: key,
			title,
			lastActiveAt: lastActiveNow,
		})
		.onConflictDoNothing()
		.returning();
	if (made) return { thread: made, isNew: true };
	const [thread] = await tx
		.update(chatsThreads)
		.set({ lastActiveAt: lastActiveNow })
		.where(
			key === null
				? eq(chatsThreads.automationRunId, runId)
				: and(
						eq(chatsThreads.automationId, automationId),
						eq(chatsThreads.groupId, groupId),
						eq(chatsThreads.resourceKey, key),
					),
		)
		.returning();
	if (!thread) throw new Error("The event's thread was not stored");
	return { thread, isNew: false };
}
