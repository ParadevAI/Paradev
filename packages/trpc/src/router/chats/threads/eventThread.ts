import { db } from "@superset/db/client";
import { type chatsMessages, chatsThreads } from "@superset/db/schema";
import { and, eq } from "drizzle-orm";
import { openThread, type ThreadRow } from "./threads";

type MessageRow = typeof chatsMessages.$inferSelect;
type NewMessage = typeof chatsMessages.$inferInsert;

interface EventPlace {
	groupId: string;
	agentId: string;
	automationId: string;
	runId: string;
	/** What the event is about (`threadKey`); null for one that stands alone. */
	key: string | null;
	title: string;
}

async function threadOf(event: EventPlace): Promise<ThreadRow | null> {
	const [thread] = await db
		.select()
		.from(chatsThreads)
		.where(
			event.key === null
				? eq(chatsThreads.automationRunId, event.runId)
				: and(
						eq(chatsThreads.automationId, event.automationId),
						eq(chatsThreads.groupId, event.groupId),
						eq(chatsThreads.resourceKey, event.key),
					),
		);
	return thread ?? null;
}

/**
 * The thread an automation's event goes to: the one its trigger has in the chat for the thing the event is about, or a
 * new one that `first` opens. Of two events that open it at once, the unique index lets one in and the other joins.
 */
export async function threadForEvent(
	event: EventPlace,
	first: Omit<NewMessage, "groupId" | "threadId">,
): Promise<{ thread: ThreadRow; message?: MessageRow }> {
	const known = await threadOf(event);
	if (known) return { thread: known };
	return openThread(
		{
			groupId: event.groupId,
			agentId: event.agentId,
			automationId: event.automationId,
			automationRunId: event.runId,
			resourceKey: event.key,
			title: event.title,
		},
		first,
	).catch(async (error: unknown) => {
		const won = await threadOf(event);
		if (!won) throw error;
		return { thread: won };
	});
}
