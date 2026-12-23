import { db } from "@superset/db/client";
import {
	chatsGroupMembers,
	chatsMessages,
	chatsTasks,
	chatsThreads,
	tasks,
	users,
} from "@superset/db/schema";
import { chatsGroupChannel } from "@superset/shared/chats-realtime";
import { and, eq, isNotNull, isNull } from "drizzle-orm";
import { publishChats } from "../publish";
import { loadRoster, writeMentionTokens } from "../turns/roster";
import { messageView, toUser } from "../views";
import { publishIn } from "./place";
import { newThreadView, type ThreadRow, touchThread } from "./threads";

export async function findTaskThread(
	taskId: string,
): Promise<ThreadRow | null> {
	const [thread] = await db
		.select()
		.from(chatsThreads)
		.where(eq(chatsThreads.taskId, taskId));
	return thread ?? null;
}

/** The task's thread, made when there is none. It is made by whoever made the task. */
export async function openTaskThread(task: {
	id: string;
	groupId: string;
	createdBy: string | null;
	createdByAgentId: string | null;
}): Promise<ThreadRow> {
	const open = await findTaskThread(task.id);
	if (open) return open;
	const [made] = await db
		.insert(chatsThreads)
		.values({
			groupId: task.groupId,
			taskId: task.id,
			createdBy: task.createdByAgentId ? null : task.createdBy,
			createdByAgentId: task.createdByAgentId,
		})
		.onConflictDoNothing({
			target: chatsThreads.taskId,
			where: isNotNull(chatsThreads.taskId),
		})
		.returning();
	if (made) {
		publishChats(chatsGroupChannel(made.groupId), {
			type: "thread.created",
			thread: newThreadView(made),
		});
		return made;
	}
	const other = await findTaskThread(task.id);
	if (!other) throw new Error("The task's thread was not stored");
	return other;
}

/** Whether it is the thread of a task that no Dev has: there a Dev answers only when mentioned. */
export async function isThreadOfPersonsTask(
	threadId: string,
): Promise<boolean> {
	const [row] = await db
		.select({ taskId: chatsTasks.taskId })
		.from(chatsThreads)
		.innerJoin(chatsTasks, eq(chatsTasks.taskId, chatsThreads.taskId))
		.where(
			and(eq(chatsThreads.id, threadId), isNull(chatsTasks.assigneeAgentId)),
		);
	return row !== undefined;
}

/** Which task a thread is about, for a turn there that is not the task's own. */
export async function threadTaskNote(threadId: string): Promise<string | null> {
	const [task] = await db
		.select({ id: tasks.id })
		.from(chatsThreads)
		.innerJoin(tasks, eq(tasks.id, chatsThreads.taskId))
		.where(eq(chatsThreads.id, threadId));
	return task
		? `The thread is about the task ${task.id}. \`dev task show ${task.id}\` reads it with its notes.`
		: null;
}

/**
 * The last words of a task's turn, as the Dev's message in the thread. Returns
 * the message's id, also when the turn had already said the same: the note on
 * the task takes that id, so an app that shows both knows they are one.
 */
export async function postTaskAnswer(
	turn: { id: string; agentId: string; groupId: string; threadId: string },
	answer: string,
): Promise<string> {
	const [devs, people] = await Promise.all([
		loadRoster(turn.groupId),
		db
			.select({ user: users })
			.from(chatsGroupMembers)
			.innerJoin(users, eq(users.id, chatsGroupMembers.userId))
			.where(eq(chatsGroupMembers.groupId, turn.groupId)),
	]);
	const text = writeMentionTokens(answer, {
		devs,
		people: people.map(({ user }) => ({
			id: user.id,
			name: toUser(user).displayName,
		})),
	});
	const [said] = await db
		.select({ id: chatsMessages.id })
		.from(chatsMessages)
		.where(
			and(
				eq(chatsMessages.turnId, turn.id),
				eq(chatsMessages.threadId, turn.threadId),
				eq(chatsMessages.text, text),
			),
		)
		.limit(1);
	if (said) return said.id;
	const [message] = await db
		.insert(chatsMessages)
		.values({
			groupId: turn.groupId,
			threadId: turn.threadId,
			authorAgentId: turn.agentId,
			turnId: turn.id,
			text,
		})
		.returning();
	if (!message) throw new Error("The task's answer was not stored");
	publishIn(turn, {
		type: "message.created",
		message: await messageView(message),
		task: null,
	});
	await touchThread(turn);
	return message.id;
}
