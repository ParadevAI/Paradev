import { db } from "@superset/db/client";
import {
	chatsAgents,
	chatsGroupMembers,
	chatsGroups,
	chatsMessages,
	chatsQuestions,
	chatsTaskNotes,
	users,
} from "@superset/db/schema";
import { and, desc, eq, notExists } from "drizzle-orm";
import type { Place } from "../threads/place";
import { postTaskAnswer } from "../threads/task-thread";
import { formatTime, turnHeader } from "../turns/turn-header";
import { toUser } from "../views";
import {
	addNotes,
	findChatTask,
	publishTask,
	setTaskStatus,
} from "./task-store";

/** As many of a task's latest notes as its turn reads. */
const NOTES_EXCERPT = 10;

const REMIND_IN_CHAT =
	"It's this task's reminder time. Remind whoever it's for in the chat now with `send_update` (mention them; if it's for your owner in your 1:1, just tell them), then do any part of it you can.";

const REMINDED_IN_MAIN_CHAT =
	"It's this task's reminder time. The reminder is posted in the main chat already, so don't remind anyone here: do any part of the task you can.";

const workInChat = (taskId: string) =>
	`Do the work now. Post what people should see in the chat with \`send_update\` (a line when there's progress worth knowing, then the result, as short as it can be); your final message goes on the task as your note, not in the chat. Comment on the task only what someone looking at it later needs, not every step: \`dev task comment ${taskId} "<note>"\`. The task is marked done when this turn ends, so say in the chat anything people need to know or do. If you need something from a person first, ask with the question tool (the task waits for the answer). If it can't be finished now (blocked on someone, or it failed), say so in the chat and \`dev task update ${taskId} --status todo\` so it stays open.`;

const workInThread = (taskId: string) =>
	`Do the work now, here in the task's thread. Your final message is posted in the thread and kept on the task as your note: make it the result, as short as it can be, with anything people need to know or do. Before that, post a line with \`send_update\` only when there's progress worth knowing, and don't say anything twice. People read the task's notes in this thread too, so don't comment on the task as well. The task is marked done when this turn ends. If you need something from a person first, ask with the question tool (the task waits for the answer). If it can't be finished now (blocked on someone, or it failed), say so in your final message and \`dev task update ${taskId} --status todo\` so it stays open.`;

/**
 * A task's turn: which task, in which chat, who asked, where it stands and
 * what was noted on it so far, then how to work on it. Null when the task is
 * gone.
 */
export async function taskTurnText(
	taskId: string,
	threadId: string | null,
	now: Date,
): Promise<{ text: string; userId: string | null } | null> {
	const found = await findChatTask(taskId);
	if (!found) return null;
	const { task, chat } = found;
	const [[group], people, [creator], [creatorDev], notes] = await Promise.all([
		db.select().from(chatsGroups).where(eq(chatsGroups.id, chat.groupId)),
		db
			.select({ user: users })
			.from(chatsGroupMembers)
			.innerJoin(users, eq(users.id, chatsGroupMembers.userId))
			.where(eq(chatsGroupMembers.groupId, chat.groupId)),
		db.select().from(users).where(eq(users.id, task.creatorId)),
		chat.createdByAgentId
			? db
					.select({ name: chatsAgents.name })
					.from(chatsAgents)
					.where(eq(chatsAgents.id, chat.createdByAgentId))
			: [],
		db
			.select()
			.from(chatsTaskNotes)
			.where(
				and(
					eq(chatsTaskNotes.taskId, taskId),
					// The thread's messages come with the turn, those that are notes too.
					threadId === null
						? undefined
						: notExists(
								db
									.select({ id: chatsMessages.id })
									.from(chatsMessages)
									.where(eq(chatsMessages.id, chatsTaskNotes.id)),
							),
				),
			)
			.orderBy(desc(chatsTaskNotes.createdAt))
			.limit(NOTES_EXCERPT),
	]);
	if (!group) return null;
	const due =
		chat.scheduledAt !== null && chat.scheduledAt.getTime() <= now.getTime();
	const reminder = due && chat.remind;
	const when = chat.scheduledAt
		? `scheduled for ${formatTime(chat.scheduledAt)}${chat.remind ? " (a reminder)" : ""}`
		: task.dueDate
			? `due ${task.dueDate.toISOString().slice(0, 10)}`
			: null;
	const header = turnHeader(
		reminder ? "Task reminder" : due ? "Scheduled task" : "Task",
		[
			[
				"Chat",
				group.kind === "direct"
					? `your 1:1 with ${people.map(({ user }) => toUser(user).displayName).join(", ") || "its owner"}`
					: `the group "${group.title}"`,
			],
			["Task", `${task.id} "${task.title}"`],
			[
				"Asked by",
				creatorDev?.name ?? (creator ? toUser(creator).displayName : "someone"),
			],
			["Status", [found.status, when].filter(Boolean).join(", ")],
			["Time", formatTime(now)],
		],
	);
	const log = notes
		.reverse()
		.map(
			(note) =>
				`- ${formatTime(note.createdAt)} ${note.kind}${note.text ? `: ${note.text}` : ""}`,
		);
	return {
		userId: task.creatorId,
		text: [
			header,
			...(task.description ? [task.description] : []),
			...(log.length
				? [`Its activity so far (oldest first):\n${log.join("\n")}`]
				: []),
			...(reminder
				? [threadId === null ? REMIND_IN_CHAT : REMINDED_IN_MAIN_CHAT]
				: []),
			threadId === null ? workInChat(task.id) : workInThread(task.id),
		].join("\n\n"),
	};
}

/** The task's Dev started on it: to do → in progress, noted once. */
export async function markTaskStarted(taskId: string, agentId: string) {
	const found = await findChatTask(taskId);
	if (!found || found.status !== "todo") return;
	const moved = await setTaskStatus(
		found,
		"in_progress",
		{ kind: "dev", agentId, userId: null },
		{ kind: "started" },
	);
	if (moved) await publishTask(taskId);
}

/** Whether a question about the task is still open with its turn let go, so its answer starts a new turn. */
async function waitsOnAnswer(taskId: string) {
	const [open] = await db
		.select({ id: chatsQuestions.id })
		.from(chatsQuestions)
		.where(
			and(
				eq(chatsQuestions.taskId, taskId),
				eq(chatsQuestions.status, "open"),
				eq(chatsQuestions.turnWaiting, false),
			),
		)
		.limit(1);
	return open !== undefined;
}

/**
 * The task's turn ended. A task its Dev left in progress is done: what people
 * need was said in the chat. It stays in progress while it waits on an answer,
 * and one whose turn failed goes back to to do with the reason. One the Dev
 * finished or put back itself is left as it is. The Dev's last words become
 * its note on the task, and in the task's thread also its message there, with
 * the note's id. A task with a thread that is no longer this Dev's keeps its
 * status.
 */
export async function markTaskTurnEnded(
	turn: { id: string; taskId: string; agentId: string } & Place,
	result: { error: string | null; superseded: boolean; answer: string | null },
) {
	const found = await findChatTask(turn.taskId);
	if (!found || result.superseded) return;
	const actor = { kind: "dev" as const, agentId: turn.agentId, userId: null };
	const answer = result.answer?.trim();
	if (answer && !result.error) {
		const { threadId } = turn;
		const id =
			threadId === null
				? undefined
				: await postTaskAnswer({ ...turn, threadId }, answer);
		await addNotes(found, actor, [{ id, kind: "progress", text: answer }]);
	}
	const isItsTask =
		turn.threadId === null || found.chat.assigneeAgentId === turn.agentId;
	if (!result.error && (!isItsTask || (await waitsOnAnswer(turn.taskId))))
		return;
	if (result.error) {
		const moved =
			isItsTask &&
			found.status === "in_progress" &&
			(await setTaskStatus(
				found,
				"todo",
				turn.threadId === null ? actor : { ...actor, turnId: turn.id },
				{ kind: "failed", text: result.error },
			));
		if (!moved) {
			await addNotes(found, actor, [{ kind: "failed", text: result.error }]);
		}
	} else if (found.status === "in_progress") {
		await setTaskStatus(found, "done", actor, { kind: "done" });
	} else {
		return;
	}
	await publishTask(turn.taskId);
}

/**
 * Whether the task says why the turn failed: people read its timeline in the
 * task's thread, so a message there would say it twice. A comment's turn has
 * it added here; a task's own turn got it from `markTaskTurnEnded`.
 */
export async function failureIsOnTask(
	turn: {
		id: string;
		agentId: string;
		taskId: string | null;
		taskNoteId: string | null;
	} & Pick<Place, "threadId">,
	error: string,
): Promise<boolean> {
	if (turn.threadId === null) return false;
	if (turn.taskId) return true;
	if (!turn.taskNoteId) return false;
	const [comment] = await db
		.select({ taskId: chatsTaskNotes.taskId })
		.from(chatsTaskNotes)
		.where(eq(chatsTaskNotes.id, turn.taskNoteId));
	const found = comment && (await findChatTask(comment.taskId));
	if (!found) return false;
	await addNotes(found, { kind: "dev", agentId: turn.agentId, userId: null }, [
		{ id: turn.id, kind: "failed", text: error },
	]);
	return true;
}
