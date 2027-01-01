import { db } from "@superset/db/client";
import { chatsGroupMembers, chatsGroups, members } from "@superset/db/schema";
import { and, eq } from "drizzle-orm";
import { mainOf, type Place } from "../../threads/place";
import { findThread, type ThreadRow } from "../../threads/threads";
import { notFound } from "../errors";

/**
 * Answers "not found" to a non-member, so a group's existence does not leak. Someone who left the group's
 * organization is no longer a member of its chats. Returns the member's role.
 */
export async function assertMember(userId: string, groupId: string) {
	const [row] = await db
		.select({ role: chatsGroupMembers.role })
		.from(chatsGroupMembers)
		.innerJoin(chatsGroups, eq(chatsGroups.id, chatsGroupMembers.groupId))
		.innerJoin(
			members,
			and(
				eq(members.organizationId, chatsGroups.organizationId),
				eq(members.userId, chatsGroupMembers.userId),
			),
		)
		.where(
			and(
				eq(chatsGroupMembers.groupId, groupId),
				eq(chatsGroupMembers.userId, userId),
			),
		);
	if (!row) throw notFound("Group not found");
	return row.role;
}

/** The thread, for a member of its chat; anyone else hears "not found". */
export async function memberThread(
	userId: string,
	threadId: string,
): Promise<ThreadRow> {
	const thread = await findThread(threadId);
	if (!thread) throw notFound("Thread not found");
	await assertMember(userId, thread.groupId).catch(() => {
		throw notFound("Thread not found");
	});
	return thread;
}

/** Where a member of the chat writes: in one of its threads, or in its main conversation. */
export async function memberPlace(
	userId: string,
	{ groupId, threadId }: { groupId: string; threadId?: string },
): Promise<Place> {
	await assertMember(userId, groupId);
	if (!threadId) return mainOf({ groupId });
	const thread = await findThread(threadId);
	if (thread?.groupId !== groupId) throw notFound("Thread not found");
	return { groupId, threadId };
}
