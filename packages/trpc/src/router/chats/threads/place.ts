import { chatsGroupChannel } from "@superset/shared/chats-realtime";
import { and, eq, isNull, type SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { publishChats } from "../publish";

/**
 * Where in a chat something is: in one of its threads, or in its main conversation when `threadId` is null.
 * People and the API call a thread a session; `chats.sessions` holds a Dev's memory of one.
 */
export interface Place {
	groupId: string;
	threadId: string | null;
}

export const mainOf = ({ groupId }: Pick<Place, "groupId">): Place => ({
	groupId,
	threadId: null,
});

export const inPlace = (
	columns: { groupId: PgColumn; threadId: PgColumn },
	place: Place,
): SQL =>
	and(
		eq(columns.groupId, place.groupId),
		place.threadId === null
			? isNull(columns.threadId)
			: eq(columns.threadId, place.threadId),
	) as SQL;

/**
 * Sends an event of a place to the chat's sockets. One of a thread goes inside a `session.event`, which apps from
 * before sessions drop: they would show it in the main conversation.
 */
export function publishIn(
	place: Place,
	event: { type: string } & Record<string, unknown>,
	options?: { ephemeral?: boolean },
): void {
	const { groupId, threadId } = place;
	publishChats(
		chatsGroupChannel(groupId),
		threadId === null
			? event
			: { type: "session.event", groupId, sessionId: threadId, event },
		options,
	);
}
