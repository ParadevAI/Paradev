import {
	mentionToken,
	parseMentionTokens,
	plainText,
	renderMentions,
} from "@superset/chats-core";
import type { ApiThread, ApiThreadRead } from "@superset/chats-sync";
import { db, dbWs } from "@superset/db/client";
import {
	chatsGroupMembers,
	chatsMessages,
	chatsQuestions,
	chatsTasks,
	chatsThreadReads,
	chatsThreads,
	chatsTurns,
	tasks,
} from "@superset/db/schema";
import {
	chatsGroupChannel,
	chatsUserChannel,
} from "@superset/shared/chats-realtime";
import {
	and,
	asc,
	desc,
	eq,
	exists,
	getTableColumns,
	gt,
	inArray,
	isNotNull,
	isNull,
	lte,
	ne,
	notExists,
	or,
	sql,
} from "drizzle-orm";
import { publishChats } from "../publish";
import { STALE_TURN_MS } from "../turns/flow";
import { mentionNames, messageView } from "../views";
import type { Place } from "./place";

export type ThreadRow = typeof chatsThreads.$inferSelect;
type MessageRow = typeof chatsMessages.$inferSelect;
type NewMessage = typeof chatsMessages.$inferInsert;

const TITLE_MAX = 80;
const UNREAD_MAX = 99;

/** A task deleted outside the chats keeps its rows, its thread too, and nobody sees them. */
export const taskNotDeleted = () =>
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
	const said = renderMentions(text, (ref) => names.get(ref.id) ?? "someone");
	const line = said
		.split("\n")
		.filter((part) => !part.trim().startsWith("```"))
		.map(plainText)
		.find((part) => part.length > 0);
	const letters = [...(line ?? plainText(said))];
	return letters.length > TITLE_MAX
		? `${letters.slice(0, TITLE_MAX - 1).join("")}…`
		: letters.join("");
}

/** In milliseconds, as the apps send it back to ask for the threads before it. */
const lastActiveNow = sql`date_trunc('milliseconds', now())`;

type NewThread = Omit<typeof chatsThreads.$inferInsert, "id">;
type FirstMessage = Omit<NewMessage, "groupId" | "threadId">;

/** A new thread with the message that opens it, or none: a task's thread opens empty. Its writer has read it. */
export function openThread(
	thread: NewThread,
	first: FirstMessage,
): Promise<{ thread: ThreadRow; message: MessageRow }>;
export function openThread(
	thread: NewThread,
	first: null,
): Promise<{ thread: ThreadRow; message: null }>;
export async function openThread(
	thread: NewThread,
	first: FirstMessage | null,
): Promise<{ thread: ThreadRow; message: MessageRow | null }> {
	return dbWs.transaction(async (tx) => {
		const [made] = await tx
			.insert(chatsThreads)
			.values({ ...thread, lastActiveAt: lastActiveNow })
			.returning();
		if (!made) throw new Error("The thread was not stored");
		if (!first) return { thread: made, message: null };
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

/** Tells the chat's members of a new thread, with its first message: two events could come in the wrong order. */
export async function announceThread(
	thread: ThreadRow,
	message: MessageRow | null,
): Promise<void> {
	publishChats(chatsGroupChannel(thread.groupId), {
		type: "thread.created",
		thread: newThreadView(thread),
		message: message && (await messageView(message)),
	});
}

/** Tells a person's devices how far they have read a thread; `thread.followed` when they did not look at it. */
export function tellRead(
	userId: string,
	message: Pick<MessageRow, "id" | "createdAt" | "groupId" | "threadId">,
	type: "thread.read" | "thread.followed" = "thread.read",
): ApiThreadRead {
	const read = {
		groupId: message.groupId,
		threadId: message.threadId as string,
		messageId: message.id,
		messageAt: message.createdAt.toISOString(),
	};
	publishChats(chatsUserChannel(userId), { type, read });
	return read;
}

/** The person follows the thread from the message on. A thread they follow already keeps what is unread in it. */
export async function followThread(
	userId: string,
	message: Pick<MessageRow, "id" | "createdAt" | "groupId" | "threadId">,
): Promise<void> {
	const [row] = await db
		.insert(chatsThreadReads)
		.values(readOf(userId, message))
		.onConflictDoNothing()
		.returning({ threadId: chatsThreadReads.threadId });
	if (row) tellRead(userId, message, "thread.followed");
}

/** Whom a message in a thread mentions follows the thread from then on, and has the message unread. Never fails the message. */
export async function followMentioned(
	message: Pick<
		MessageRow,
		"id" | "text" | "authorId" | "createdAt" | "groupId" | "threadId"
	>,
): Promise<void> {
	if (message.threadId === null) return;
	const ids = parseMentionTokens(message.text).flatMap(({ kind, id }) =>
		kind === "user" && id !== message.authorId ? [id] : [],
	);
	if (ids.length === 0) return;
	const createdAt = new Date(message.createdAt.getTime() - 1);
	try {
		const mentioned = await db
			.select({ userId: chatsGroupMembers.userId })
			.from(chatsGroupMembers)
			.where(
				and(
					eq(chatsGroupMembers.groupId, message.groupId),
					inArray(chatsGroupMembers.userId, ids),
				),
			);
		await Promise.all(
			mentioned.map(({ userId }) =>
				followThread(userId, { ...message, createdAt }),
			),
		);
	} catch (error) {
		console.error(
			`[chats] thread ${message.threadId}: who message ${message.id} mentions does not follow it:`,
			error,
		);
	}
}

/** The person has read the thread up to the message, and their other devices hear it; null when they already had. */
export async function readThread(
	userId: string,
	message: Pick<MessageRow, "id" | "createdAt" | "groupId" | "threadId">,
): Promise<ApiThreadRead | null> {
	const { threadId, ...read } = readOf(userId, message);
	const [row] = await db
		.insert(chatsThreadReads)
		.values({ threadId, ...read })
		.onConflictDoUpdate({
			target: [chatsThreadReads.userId, chatsThreadReads.threadId],
			set: { ...read, lastReadAt: sql`now()` },
			setWhere: sql`(${chatsThreadReads.lastReadMessageAt}, ${chatsThreadReads.lastReadMessageId}) < (excluded.last_read_message_at, excluded.last_read_message_id)`,
		})
		.returning({ threadId: chatsThreadReads.threadId });
	if (!row) {
		// Nothing new to read, but they looked again: what a turn did there since is seen.
		await db
			.update(chatsThreadReads)
			.set({ lastReadAt: sql`now()` })
			.where(
				and(
					eq(chatsThreadReads.userId, userId),
					eq(chatsThreadReads.threadId, threadId),
				),
			);
		return null;
	}
	return tellRead(userId, message);
}

/** Who leaves the chat follows none of its threads any more. */
export async function unfollowThreads(
	tx: Pick<typeof dbWs, "delete" | "select">,
	{ groupId, userId }: { groupId: string; userId: string },
): Promise<void> {
	await tx
		.delete(chatsThreadReads)
		.where(
			and(
				eq(chatsThreadReads.userId, userId),
				inArray(
					chatsThreadReads.threadId,
					tx
						.select({ id: chatsThreads.id })
						.from(chatsThreads)
						.where(eq(chatsThreads.groupId, groupId)),
				),
			),
		);
}

/** A thread that a person started goes by its first message, so what they edit or delete there leaves the title too. */
export async function retitleThread({ groupId, threadId }: Place) {
	if (threadId === null) return;
	const [first] = await db
		.select({ text: chatsMessages.text })
		.from(chatsMessages)
		.where(
			and(eq(chatsMessages.threadId, threadId), ne(chatsMessages.text, "")),
		)
		.orderBy(asc(chatsMessages.createdAt), asc(chatsMessages.id))
		.limit(1);
	const title = await titleFrom(first?.text ?? "");
	const [renamed] = await db
		.update(chatsThreads)
		.set({ title })
		.where(
			and(
				eq(chatsThreads.id, threadId),
				isNotNull(chatsThreads.createdBy),
				isNull(chatsThreads.taskId),
				isNull(chatsThreads.automationId),
				ne(chatsThreads.title, title),
			),
		)
		.returning({ id: chatsThreads.id });
	if (renamed)
		publishChats(chatsGroupChannel(groupId), {
			type: "thread.renamed",
			groupId,
			threadId,
			title,
		});
}

/** Something was said there: a thread moves up in the chat's list. */
export async function touchThread({ threadId }: Pick<Place, "threadId">) {
	if (threadId === null) return;
	await db
		.update(chatsThreads)
		.set({ lastActiveAt: lastActiveNow })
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
	followed: false,
	unread: 0,
	mentions: 0,
});

/** The turn still waits or runs: one that began long ago was lost. */
export const isAlive = (now: Date) =>
	sql`coalesce(${chatsTurns.startedAt}, ${chatsTurns.createdAt}) > ${new Date(now.getTime() - STALE_TURN_MS).toISOString()}::timestamptz`;

const openTurn = (now: Date) =>
	and(
		inArray(chatsTurns.status, ["queued", "running"]),
		eq(chatsTurns.superseded, false),
		isNull(chatsTurns.parentTurnId),
		isNull(chatsTurns.joinedTurnId),
		isAlive(now),
	);

/** An expired question still takes an answer, until it has one. */
export const unanswered = and(
	inArray(chatsQuestions.status, ["open", "expired"]),
	isNull(chatsQuestions.answer),
);

/** A question that somebody still has to look at: one who may answer it and wrote there since has done so. */
export const needsAnswer = and(
	unanswered,
	notExists(
		db
			.select({ one: sql`1` })
			.from(chatsMessages)
			.where(
				and(
					eq(chatsMessages.threadId, chatsQuestions.threadId),
					isNotNull(chatsMessages.authorId),
					gt(chatsMessages.createdAt, chatsQuestions.createdAt),
					or(
						isNull(chatsQuestions.forUserId),
						eq(chatsMessages.authorId, chatsQuestions.forUserId),
					),
				),
			),
	),
);

/** The threads with what is going on in them now, for one person. Only a thread they have read before counts as unread. */
export async function threadViews(
	threads: ThreadRow[],
	userId: string,
	now = new Date(),
): Promise<ApiThread[]> {
	if (threads.length === 0) return [];
	const ids = threads.map((thread) => thread.id);
	const [turns, questions, reads] = await Promise.all([
		db
			.select({
				id: chatsTurns.id,
				threadId: chatsTurns.threadId,
				agentId: chatsTurns.agentId,
				status: chatsTurns.status,
			})
			.from(chatsTurns)
			.where(and(inArray(chatsTurns.threadId, ids), openTurn(now))),
		db
			.select({
				id: chatsQuestions.id,
				threadId: chatsQuestions.threadId,
				forUserId: chatsQuestions.forUserId,
			})
			.from(chatsQuestions)
			.where(and(inArray(chatsQuestions.threadId, ids), needsAnswer)),
		db
			.select({
				threadId: chatsThreadReads.threadId,
				unread: sql<number>`least(count(${chatsMessages.id}), ${UNREAD_MAX})::int`,
				mentions: sql<number>`least(count(${chatsMessages.id}) filter (where position(${mentionToken({ kind: "user", id: userId })} in lower(${chatsMessages.text})) > 0), ${UNREAD_MAX})::int`,
			})
			.from(chatsThreadReads)
			.leftJoin(
				chatsMessages,
				and(
					eq(chatsMessages.threadId, chatsThreadReads.threadId),
					sql`(date_trunc('milliseconds', ${chatsMessages.createdAt}), ${chatsMessages.id}) > (${chatsThreadReads.lastReadMessageAt}, ${chatsThreadReads.lastReadMessageId})`,
					sql`${chatsMessages.authorId} is distinct from ${userId}`,
					or(
						isNotNull(chatsMessages.authorId),
						isNotNull(chatsMessages.authorAgentId),
					),
					isNull(chatsMessages.event),
				),
			)
			.where(
				and(
					eq(chatsThreadReads.userId, userId),
					inArray(chatsThreadReads.threadId, ids),
				),
			)
			.groupBy(chatsThreadReads.threadId),
	]);
	const readsOf = new Map(reads.map((read) => [read.threadId, read]));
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
		followed: readsOf.has(thread.id),
		unread: readsOf.get(thread.id)?.unread ?? 0,
		mentions: readsOf.get(thread.id)?.mentions ?? 0,
	}));
}

/** A page of a chat's threads, the one used last first: all, or those of one task or one trigger. */
export async function threadsOfChat(
	groupId: string,
	{
		before,
		taskId,
		automationId,
		limit,
	}: {
		before?: { at: Date; id: string };
		taskId?: string;
		automationId?: string;
		limit: number;
	},
): Promise<{ threads: ThreadRow[]; hasMore: boolean }> {
	const rows = await db
		.select()
		.from(chatsThreads)
		.where(
			and(
				eq(chatsThreads.groupId, groupId),
				taskNotDeleted(),
				taskId ? eq(chatsThreads.taskId, taskId) : undefined,
				automationId ? eq(chatsThreads.automationId, automationId) : undefined,
				before
					? sql`(${chatsThreads.lastActiveAt}, ${chatsThreads.id}) < (${before.at.toISOString()}::timestamptz, ${before.id}::uuid)`
					: undefined,
			),
		)
		.orderBy(desc(chatsThreads.lastActiveAt), desc(chatsThreads.id))
		.limit(limit + 1);
	return { threads: rows.slice(0, limit), hasMore: rows.length > limit };
}

/** The threads the apps start with: each chat's last used, and any where a Dev has work or a question is open. */
export async function currentThreads(
	groupIds: string[],
	limit: number,
	now = new Date(),
): Promise<ThreadRow[]> {
	if (groupIds.length === 0) return [];
	const ranked = db
		.select({
			...getTableColumns(chatsThreads),
			rank: sql<number>`row_number() over (partition by ${chatsThreads.groupId} order by ${chatsThreads.lastActiveAt} desc, ${chatsThreads.id} desc)`.as(
				"rank",
			),
		})
		.from(chatsThreads)
		.where(and(inArray(chatsThreads.groupId, groupIds), taskNotDeleted()))
		.as("ranked");
	const rows = await db
		.select()
		.from(ranked)
		.where(
			or(
				lte(ranked.rank, limit),
				exists(
					db
						.select({ one: sql`1` })
						.from(chatsTurns)
						.where(and(eq(chatsTurns.threadId, ranked.id), openTurn(now))),
				),
				exists(
					db
						.select({ one: sql`1` })
						.from(chatsQuestions)
						.where(and(eq(chatsQuestions.threadId, ranked.id), needsAnswer)),
				),
			),
		)
		.orderBy(desc(ranked.lastActiveAt), desc(ranked.id));
	return rows.map(({ rank: _rank, ...thread }) => thread);
}
