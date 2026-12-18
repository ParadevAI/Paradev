import { db } from "@superset/db/client";
import { chatsAgents, chatsGroupAgents } from "@superset/db/schema";
import { and, eq } from "drizzle-orm";
import { runtimeForTurn, type TurnDeps } from "../../turns/engine";
import {
	recordEvent,
	taskTrigger,
	triggerOwner,
} from "../../turns/trigger-store";
import { queueIfWaiting } from "../../turns/trigger-turns";
import type { ChatTask } from "../task-store";

/** What a person did to a task that its Dev hears of. */
export type TaskUpdate =
	| { kind: "comment"; text: string; noteId: string }
	| { kind: "done" | "reopened" };

const LINK = /https?:\/\/\S+/;

/**
 * The Dev a person's update on a task goes to: its assignee, else the Dev
 * that made it, while in the task's chat. A member's Dev that only made the
 * task acts with its owner's access: only its owner's updates reach it.
 */
export async function taskDev(
	found: ChatTask,
	byUserId: string,
): Promise<string | null> {
	const agentId = found.chat.assigneeAgentId ?? found.chat.createdByAgentId;
	if (!agentId) return null;
	const [dev] = await db
		.select({ ownerUserId: chatsAgents.ownerUserId })
		.from(chatsGroupAgents)
		.innerJoin(chatsAgents, eq(chatsAgents.id, chatsGroupAgents.agentId))
		.where(
			and(
				eq(chatsGroupAgents.groupId, found.chat.groupId),
				eq(chatsGroupAgents.agentId, agentId),
			),
		);
	if (!dev) return null;
	const isAssignee = found.chat.assigneeAgentId === agentId;
	if (!isAssignee && dev.ownerUserId && dev.ownerUserId !== byUserId)
		return null;
	return agentId;
}

function eventOf(
	found: ChatTask,
	by: { id: string; name: string },
	update: TaskUpdate,
	now: Date,
) {
	const task = {
		id: found.task.id,
		title: found.task.title,
		status: found.status,
	};
	if (update.kind === "comment") {
		return {
			deliveryId: `comment:${update.noteId}`,
			title: `${by.name} commented on "${found.task.title}"`,
			payload: {
				kind: "comment",
				task,
				comment: { by: by.name, text: update.text },
			},
		};
	}
	return {
		deliveryId: `${update.kind}:${found.task.id}:${now.getTime()}`,
		title:
			update.kind === "done"
				? `${by.name} marked "${found.task.title}" done`
				: `${by.name} reopened "${found.task.title}"`,
		payload: {
			kind: update.kind,
			task: { ...task, description: found.task.description ?? "" },
			by: by.name,
		},
	};
}

/**
 * A person's update on a task, for a Dev whose turns run as functions: an
 * event on its "Task updates" trigger in the task's chat, and a turn for it
 * unless the task's own turn holds it.
 * Done and reopen make one only when the task's description has a link or
 * the trigger has instructions: otherwise the Dev has nothing to do. False
 * when the Dev's turns run in its box, which hears of comments as before.
 */
export async function recordTaskUpdate(
	deps: TurnDeps,
	found: ChatTask,
	by: { id: string; name: string },
	update: TaskUpdate,
): Promise<boolean> {
	const agentId = await taskDev(found, by.id);
	if (!agentId) return true;
	if ((await runtimeForTurn(deps, agentId)) !== "function") return false;
	const now = deps.now?.() ?? new Date();
	const trigger = await taskTrigger(agentId, found.chat.groupId, now);
	if (
		update.kind !== "comment" &&
		!LINK.test(found.task.description ?? "") &&
		!trigger.instructions.trim()
	)
		return true;
	const event = await recordEvent(
		trigger,
		{
			...eventOf(found, by, update, now),
			taskId: found.task.id,
			byUserId: by.id,
		},
		now,
	);
	if (event?.status === "pending")
		await queueIfWaiting(
			deps,
			trigger,
			(await triggerOwner(trigger.agentId)) ?? by.id,
		);
	else if (event)
		console.info(
			`[chats] trigger ${trigger.id}: event ${event.id} was stored ${event.status}`,
		);
	return true;
}
