import type { ApiMessage } from "@superset/chats-sync";
import { db } from "@superset/db/client";
import { chatsMessages } from "@superset/db/schema";
import {
	and,
	asc,
	desc,
	eq,
	getTableColumns,
	gte,
	inArray,
	isNotNull,
	lte,
	sql,
} from "drizzle-orm";
import { toMessage } from "../views";

/** As many events of a chat as one load gives. */
const EVENTS_MAX = 200;

const isThreadEvent = and(
	isNotNull(chatsMessages.threadId),
	isNotNull(chatsMessages.event),
);

/** When the oldest of the messages was written; null when nothing older is left, so that all before them counts too. */
export const reachOf = (
	messages: ApiMessage[],
	hasOlder: boolean,
): Date | null => {
	const [oldest] = messages;
	return hasOlder && oldest ? new Date(oldest.at) : null;
};

/** The newest events in the threads of each chat, oldest first, from when `since` says. */
export async function latestThreadEvents(
	groupIds: string[],
	since: (groupId: string) => Date | null,
): Promise<ApiMessage[]> {
	if (groupIds.length === 0) return [];
	const ranked = db
		.select({
			...getTableColumns(chatsMessages),
			rank: sql<number>`row_number() over (partition by ${chatsMessages.groupId} order by ${chatsMessages.createdAt} desc, ${chatsMessages.id} desc)`.as(
				"rank",
			),
		})
		.from(chatsMessages)
		.where(and(inArray(chatsMessages.groupId, groupIds), isThreadEvent))
		.as("ranked");
	const rows = await db
		.select()
		.from(ranked)
		.where(lte(ranked.rank, EVENTS_MAX))
		.orderBy(asc(ranked.createdAt), asc(ranked.id));
	return rows
		.filter((row) => row.createdAt >= (since(row.groupId) ?? new Date(0)))
		.map(({ rank: _rank, ...row }) => toMessage(row));
}

/** The events in the chat's threads from `since` to the message `beforeId`, oldest first. */
export async function threadEventsBefore(
	groupId: string,
	beforeId: string | undefined,
	since: Date | null,
): Promise<ApiMessage[]> {
	const rows = await db
		.select()
		.from(chatsMessages)
		.where(
			and(
				eq(chatsMessages.groupId, groupId),
				isThreadEvent,
				since ? gte(chatsMessages.createdAt, since) : undefined,
				beforeId
					? sql`(${chatsMessages.createdAt}, ${chatsMessages.id}) < (select c.created_at, c.id from ${chatsMessages} c where c.id = ${beforeId} and c.group_id = ${groupId})`
					: undefined,
			),
		)
		.orderBy(desc(chatsMessages.createdAt), desc(chatsMessages.id))
		.limit(EVENTS_MAX);
	return rows.reverse().map((row) => toMessage(row));
}
