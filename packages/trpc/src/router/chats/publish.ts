import { db } from "@superset/db/client";
import { chatsGroupMembers } from "@superset/db/schema";
import {
	CHATS_PUBLISH_PATH,
	chatsChannelGroupId,
} from "@superset/shared/chats-realtime";
import { waitUntil } from "@vercel/functions";
import { eq } from "drizzle-orm";
import { env } from "../../env";

const ATTEMPTS = 2;

type ChatsEvent = { type: string } & Record<string, unknown>;

/** For open sockets only, never stored or replayed: the next one, or a bootstrap, brings what a client missed. */
const EPHEMERAL = new Set(["typing", "chat.read"]);

interface PublishOptions {
	/** People who hear a group's event though they are no longer in it. */
	alsoTo?: string[];
	/** The member who gets their own copy on their user channel. */
	notTo?: string | null;
}

async function memberIdsOf(groupId: string): Promise<string[]> {
	const rows = await db
		.select({ userId: chatsGroupMembers.userId })
		.from(chatsGroupMembers)
		.where(eq(chatsGroupMembers.groupId, groupId));
	return rows.map((row) => row.userId);
}

export async function postChats(
	channel: string,
	data: ChatsEvent,
	options: PublishOptions,
	membersOf: (groupId: string) => Promise<string[]> = memberIdsOf,
): Promise<void> {
	const groupId = chatsChannelGroupId(channel);
	let userIds: string[] | undefined;
	for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
		try {
			if (groupId && !userIds) {
				const people = new Set([
					...(await membersOf(groupId)),
					...(options.alsoTo ?? []),
				]);
				if (options.notTo) people.delete(options.notTo);
				userIds = [...people];
			}
			const response = await fetch(`${env.REALTIME_URL}${CHATS_PUBLISH_PATH}`, {
				method: "POST",
				headers: {
					authorization: `Bearer ${env.REALTIME_NUDGE_SECRET}`,
					"content-type": "application/json",
				},
				body: JSON.stringify({
					channel,
					...(groupId ? { userIds, data: { groupId, ...data } } : { data }),
					ephemeral: EPHEMERAL.has(data.type),
				}),
				signal: AbortSignal.timeout(5_000),
			});
			if (response.ok || response.status < 500) return;
		} catch (error) {
			console.warn(
				"[chats] publish failed:",
				error instanceof Error ? error.message : error,
			);
		}
	}
}

/**
 * Sends an event to a channel's sockets after the write that caused it. A
 * group's event also goes to each member's user channel, naming its group.
 * Delivery is best effort: a client that missed one resumes by sequence
 * number, or loads everything again when the channel no longer has it.
 */
export function publishChats(
	channel: string,
	data: ChatsEvent,
	options: PublishOptions = {},
): void {
	waitUntil(postChats(channel, data, options));
}
