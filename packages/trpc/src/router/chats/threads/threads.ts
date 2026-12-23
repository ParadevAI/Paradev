import { plainText, renderMentions } from "@superset/chats-core";
import type { ApiThread } from "@superset/chats-sync";
import { db, dbWs } from "@superset/db/client";
import {
	chatsMessages,
	chatsQuestions,
	chatsTasks,
	chatsThreadReads,
	chatsThreads,
	chatsTurns,
	tasks,
} from "@superset/db/schema";
import {
	and,
	desc,
	eq,
	gt,
	inArray,
	isNotNull,
	isNull,
	lt,
	notExists,
	or,
	sql,
} from "drizzle-orm";
import { STALE_TURN_MS } from "../turns/flow";
import { mentionNames } from "../views";
import type { Place } from "./place";

export type ThreadRow = typeof chatsThreads.$inferSelect;
type MessageRow = typeof chatsMessages.$inferSelect;
type NewMessage = typeof chatsMessages.$inferInsert;

const TITLE_MAX = 80;
const UNREAD_MAX = 99;

/** A task deleted outside the chats keeps its rows, its thread too, and nobody sees them. */
const taskNotDeleted = () =>
	notExists(
		db
			.select({ id: tasks.id })
			.from(tasks)
			.where(
				and(eq(tasks.id, chatsThreads.taskId), isNotNull(tasks.deletedAt)),
			),
	);

export async function findThread(threadId: string): Promise<ThreadRow | null> {
	const [thread] = await db
		.select()
		.from(chatsThreads)
		.where(and(eq(chatsThreads.id, threadId), taskNotDeleted()));
	return thread ?? null;
}

/** The Dev that answers in a thread without a mention: the task's, in a task's thread. */
export async function devOfThread(threadId: string): Promise<string | null> {
	const [thread] = await db
		.select({
			agentId: chatsThreads.agentId,
			assigneeAgentId: chatsTasks.assigneeAgentId,
		})
		.from(chatsThreads)
		.leftJoin(chatsTasks, eq(chatsTasks.taskId, chatsThreads.taskId))
		.where(eq(chatsThreads.id, threadId));
	return thread?.agentId ?? thread?.assigneeAgentId ?? null;
}

/** What the thread's Dev is told about where it is. */
export async function threadNote(threadId: string): Promise<string> {
	const [thread] = await db
		.select({ title: chatsThreads.title, task: tasks.title })
		.from(chatsThreads)
		.leftJoin(tasks, eq(tasks.id, chatsThreads.taskId))
		.where(eq(chatsThreads.id, threadId));
	const title = thread?.title ?? thread?.task ?? "";
	return `This is a thread of the chat: "${title}". What you post goes to the thread, and people read it there. You remember only this thread here, not the main chat or its other threads.`;
}

/** A thread's name, from the first line of what was said to open it. */
export async function titleFrom(text: string): Promise<string> {
	const names = await mentionNames([text]);
	const words = plainText(
		renderMentions(text, (ref) => names.get(ref.id) ?? "someone"),
	);
	const line =
		words
			.split("\n")
			.find((part) => part.trim())
			?.trim() ?? words;
	return line.length > TITLE_MAX ? `${line.slice(0, TITLE_MAX - 1)}…` : line;
}

/** A new thread with the message that opens it. Its writer has read it. */
export async function openThread(
	thread: Omit<typeof chatsThreads.$inferInsert, "id">,
	first: Omit<NewMessage, "groupId" | "threadId">,
): Promise<{ thread: ThreadRow; message: MessageRow }> {
	return dbWs.transaction(async (tx) => {
		const [made] = await tx.insert(chatsThreads).values(thread).returning();
		if (!made) throw new Error("The thread was not stored");
		const [message] = await tx
			.insert(chatsMessages)
			.values({ ...first, groupId: made.groupId, threadId: made.id })
			.returning();
		if (!message) throw new Error("The thread's message was not stored");
		if (message.authorId)
			await tx
				.insert(chatsThreadReads)
				.values(readOf(message.authorId, message));
		return { thread: made, message };
	});
}

const readOf = (
	userId: string,
	message: Pick<MessageRow, "id" | "createdAt" | "threadId">,
) => ({
	userId,
	threadId: message.threadId as string,
	lastReadMessageId: message.id,
	lastReadMessageAt: message.createdAt,
});

/** The person has read the thread up to the message; null when they already had. */
export async function readThread(
	userId: string,
	message: Pick<MessageRow, "id" | "createdAt" | "threadId">,
) {
	const { threadId, ...read } = readOf(userId, message);
	const [row] = await db
		.insert(chatsThreadReads)
		.values({ threadId, ...read })
		.onConflictDoUpdate({
			target: [chatsThreadReads.userId, chatsThreadReads.threadId],
			set: { ...read, lastReadAt: sql`now()` },
			setWhere: sql`(${chatsThreadReads.lastReadMessageAt}, ${chatsThreadReads.lastReadMessageId}) < (excluded.last_read_message_at, excluded.last_read_message_id)`,
		})
		.returning();
	return row ?? null;
}

/** Something was said there: a thread moves up in the chat's list. */
export async function touchThread({ threadId }: Pick<Place, "threadId">) {
	if (threadId === null) return;
	await db
		.update(chatsThreads)
		.set({ lastActiveAt: sql`now()` })
		.where(eq(chatsThreads.id, threadId));
}

/** What every member sees of a new thread: nothing ran in it yet. */
export const newThreadView = (thread: ThreadRow): ApiThread => ({
	id: thread.id,
	groupId: thread.groupId,
	title: thread.title,
	taskId: thread.taskId,
	automationId: thread.automationId,
	automationRunId: thread.automationRunId,
	devId: thread.agentId,
	createdBy: thread.createdBy,
	createdByDevId: thread.createdByAgentId,
	lastActiveAt: thread.lastActiveAt.toISOString(),
	createdAt: thread.createdAt.toISOString(),
	turns: [],
	questions: [],
	unread: 0,
});

/** The threads with what is going on in them now, for one person. Only a thread they have read before counts as unread. */
export async function threadViews(
	threads: ThreadRow[],
	userId: string,
	now = new Date(),
): Promise<ApiThread[]> {
	if (threads.length === 0) return [];
	const ids = threads.map((thread) => thread.id);
	const fresh = new Date(now.getTime() - STALE_TURN_MS);
	const [turns, questions, unread] = await Promise.all([
		db
			.select({
				id: chatsTurns.id,
				threadId: chatsTurns.threadId,
				agentId: chatsTurns.agentId,
				status: chatsTurns.status,
			})
			.from(chatsTurns)
			.where(
				and(
					inArray(chatsTurns.threadId, ids),
					inArray(chatsTurns.status, ["queued", "running"]),
					eq(chatsTurns.superseded, false),
					isNull(chatsTurns.parentTurnId),
					gt(chatsTurns.createdAt, fresh),
				),
			),
		db
			.select({
				id: chatsQuestions.id,
				threadId: chatsQuestions.threadId,
				forUserId: chatsQuestions.forUserId,
			})
			.from(chatsQuestions)
			.where(
				and(
					inArray(chatsQuestions.threadId, ids),
					eq(chatsQuestions.status, "open"),
					gt(chatsQuestions.expiresAt, now),
				),
			),
		db
			.select({
				threadId: chatsThreadReads.threadId,
				unread: sql<number>`least(count(*), ${UNREAD_MAX})::int`,
			})
			.from(chatsThreadReads)
			.innerJoin(
				chatsMessages,
				eq(chatsMessages.threadId, chatsThreadReads.threadId),
			)
			.where(
				and(
					eq(chatsThreadReads.userId, userId),
					inArray(chatsThreadReads.threadId, ids),
					sql`(date_trunc('milliseconds', ${chatsMessages.createdAt}), ${chatsMessages.id}) > (${chatsThreadReads.lastReadMessageAt}, ${chatsThreadReads.lastReadMessageId})`,
					sql`${chatsMessages.authorId} is distinct from ${userId}`,
				),
			)
			.groupBy(chatsThreadReads.threadId),
	]);
	return threads.map((thread) => ({
		...newThreadView(thread),
		turns: turns
			.filter((turn) => turn.threadId === thread.id)
			.map((turn) => ({
				turnId: turn.id,
				devId: turn.agentId,
				status: turn.status === "running" ? "running" : "queued",
			})),
		questions: questions
			.filter((question) => question.threadId === thread.id)
			.map(({ id, forUserId }) => ({ id, forUserId })),
		unread: unread.find((row) => row.threadId === thread.id)?.unread ?? 0,
	}));
}

/** A chat's threads, the one used last first. */
export async function threadsOfChat(
	groupId: string,
	{ before, limit }: { before?: { at: Date; id: string }; limit: number },
): Promise<ThreadRow[]> {
	return db
		.select()
		.from(chatsThreads)
		.where(
			and(
				eq(chatsThreads.groupId, groupId),
				taskNotDeleted(),
				before
					? or(
							lt(chatsThreads.lastActiveAt, before.at),
							and(
								eq(chatsThreads.lastActiveAt, before.at),
								lt(chatsThreads.id, before.id),
							),
						)
					: undefined,
			),
		)
		.orderBy(desc(chatsThreads.lastActiveAt), desc(chatsThreads.id))
		.limit(limit);
}
