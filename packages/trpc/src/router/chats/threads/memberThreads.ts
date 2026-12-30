import type { StartedThread } from "@superset/chats-sync";
import { db } from "@superset/db/client";
import {
	chatsGroupAgents,
	chatsGroups,
	chatsMessages,
} from "@superset/db/schema";
import { and, eq } from "drizzle-orm";
import { chatsTurnRuntime } from "../turns";
import { turnFlags } from "../turns/engine";
import { invalid, notFound } from "../utils/errors";
import { wakeDevs } from "../utils/wakeDevs";
import { messageView } from "../views";
import { threadsOn } from "./flag";
import {
	announceThread,
	currentThreads,
	findThread,
	followMentioned,
	openThread,
	readThread,
	tellRead,
	threadViews,
	titleFrom,
	touchThread,
} from "./threads";

const THREADS_AT_START = 30;

type MessageRow = typeof chatsMessages.$inferSelect;

const threadsOnFor = (organizationId: string) =>
	threadsOn(chatsTurnRuntime()?.flags ?? turnFlags, organizationId);

/** The threads the apps start with; null where the organization has none. */
export async function threadsAtStart(
	userId: string,
	organizationId: string,
	groupIds: string[],
) {
	if (!(await threadsOnFor(organizationId))) return null;
	return threadViews(await currentThreads(groupIds, THREADS_AT_START), userId);
}

/** A person wrote in a thread: it moves up in the list, and they have read it. Their message is sent, so this never fails it. */
export async function wroteInThread(userId: string, message: MessageRow) {
	if (message.threadId === null) return;
	await Promise.all([
		touchThread(message),
		readThread(userId, message),
		followMentioned(message),
	]).catch((error) => {
		console.error(
			`[chats] thread ${message.threadId}: message ${message.id} was not counted as read:`,
			error,
		);
	});
}

async function sentBefore(groupId: string, clientId: string) {
	const [message] = await db
		.select()
		.from(chatsMessages)
		.where(
			and(
				eq(chatsMessages.groupId, groupId),
				eq(chatsMessages.clientId, clientId),
			),
		);
	return message ?? null;
}

async function startedThread(
	userId: string,
	message: MessageRow,
): Promise<StartedThread> {
	const row = message.threadId ? await findThread(message.threadId) : null;
	const [thread] = row ? await threadViews([row], userId) : [];
	if (!thread) throw invalid("That message is in the main conversation");
	return { thread, message: await messageView(message) };
}

/** Only a 1:1 has one Dev that answers everything; in a group a Dev is mentioned. */
async function chatOf(groupId: string) {
	const rows = await db
		.select({
			organizationId: chatsGroups.organizationId,
			kind: chatsGroups.kind,
			devId: chatsGroupAgents.agentId,
		})
		.from(chatsGroups)
		.leftJoin(chatsGroupAgents, eq(chatsGroupAgents.groupId, chatsGroups.id))
		.where(eq(chatsGroups.id, groupId));
	const [chat] = rows;
	if (!chat) throw notFound("Group not found");
	return {
		organizationId: chat.organizationId,
		devId: chat.kind === "direct" ? chat.devId : null,
	};
}

/** A person starts a thread with a message. A repeat with the same `clientId` answers with the thread already started. */
export async function startThread(
	userId: string,
	input: { groupId: string; text: string; clientId: string },
): Promise<StartedThread> {
	const before = await sentBefore(input.groupId, input.clientId);
	if (before) return startedThread(userId, before);
	const chat = await chatOf(input.groupId);
	if (!(await threadsOnFor(chat.organizationId)))
		throw invalid("Threads are not on for this organization");
	const opened = await openThread(
		{
			groupId: input.groupId,
			title: await titleFrom(input.text),
			agentId: chat.devId,
			createdBy: userId,
		},
		{ authorId: userId, text: input.text, clientId: input.clientId },
	).catch(async (error: unknown) => {
		const won = await sentBefore(input.groupId, input.clientId);
		if (!won) throw error;
		return won;
	});
	if (!("thread" in opened)) return startedThread(userId, opened);
	const { thread, message } = opened;
	await announceThread(thread, message);
	tellRead(userId, message);
	const [woken, started] = await Promise.all([
		wakeDevs(message),
		startedThread(userId, message),
		followMentioned(message),
	]);
	return { ...started, ...woken };
}
