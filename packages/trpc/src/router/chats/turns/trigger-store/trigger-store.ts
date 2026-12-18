import type {
	ApiTrigger,
	ApiTriggerBatch,
	ApiTriggerEvent,
} from "@superset/chats-sync";
import { db } from "@superset/db/client";
import {
	chatsAgents,
	type chatsTriggerBatches,
	chatsTriggerEvents,
	chatsTriggers,
} from "@superset/db/schema";
import { chatsGroupChannel } from "@superset/shared/chats-realtime";
import { and, count, eq, gte } from "drizzle-orm";
import { publishChats } from "../../publish";

export type TriggerRow = typeof chatsTriggers.$inferSelect;
export type TriggerEventRow = typeof chatsTriggerEvents.$inferSelect;
export type TriggerBatchRow = typeof chatsTriggerBatches.$inferSelect;
type EventStatus = TriggerEventRow["status"];

export const TASK_UPDATES_TITLE = "Task updates";
const TASKS_TOOLKIT = "tasks";
/** Events a Dev may get in one UTC day; later ones are stored as capped. */
export const DAILY_EVENT_CAP = 500;

const startOfUtcDay = (now: Date) =>
	new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

export async function eventsToday(agentId: string, now: Date) {
	const [row] = await db
		.select({ count: count() })
		.from(chatsTriggerEvents)
		.where(
			and(
				eq(chatsTriggerEvents.agentId, agentId),
				gte(chatsTriggerEvents.receivedAt, startOfUtcDay(now)),
			),
		);
	return row?.count ?? 0;
}

/** Whose account a trigger's turn acts for: its Dev's owner, none for a group's Dev. */
export async function triggerOwner(agentId: string): Promise<string | null> {
	const [agent] = await db
		.select({ ownerUserId: chatsAgents.ownerUserId })
		.from(chatsAgents)
		.where(eq(chatsAgents.id, agentId));
	return agent?.ownerUserId ?? null;
}

export const triggerView = async (
	row: TriggerRow,
	now: Date,
): Promise<ApiTrigger> => ({
	id: row.id,
	devId: row.agentId,
	groupId: row.groupId,
	kind: row.kind,
	userId: await triggerOwner(row.agentId),
	toolkit: TASKS_TOOLKIT,
	accountId: null,
	accountLabel: "",
	triggerType: row.kind,
	triggerName: row.title,
	config: {},
	title: row.title,
	instructions: row.instructions,
	paused: row.paused,
	eventsToday: await eventsToday(row.agentId, now),
	createdAt: row.createdAt.toISOString(),
	updatedAt: row.updatedAt.toISOString(),
});

export const batchView = (row: TriggerBatchRow): ApiTriggerBatch => ({
	id: row.id,
	groupId: row.groupId,
	triggerId: row.triggerId,
	toolkit: TASKS_TOOLKIT,
	count: row.count,
	at: row.createdAt.toISOString(),
	outcome: row.outcome,
	finished: row.finishedAt !== null,
});

/** Everyone in the chat sees a built-in trigger's events: task activity is visible there already. */
export const eventView = (row: TriggerEventRow): ApiTriggerEvent => ({
	id: row.id,
	triggerId: row.triggerId,
	batchId: row.batchId,
	toolkit: TASKS_TOOLKIT,
	title: row.title,
	subtitle: row.subtitle,
	url: row.url,
	status: row.status,
	action: row.action,
	note: row.note,
	receivedAt: row.receivedAt.toISOString(),
});

export async function publishTrigger(row: TriggerRow, now: Date) {
	publishChats(chatsGroupChannel(row.groupId), {
		type: "trigger.changed",
		trigger: await triggerView(row, now),
	});
}

export function publishBatch(row: TriggerBatchRow) {
	publishChats(chatsGroupChannel(row.groupId), {
		type: "trigger.batch",
		batch: batchView(row),
	});
}

/** The Dev's "Task updates" trigger in a chat, made on first use and announced. */
export async function taskTrigger(
	agentId: string,
	groupId: string,
	now: Date,
): Promise<TriggerRow> {
	const where = and(
		eq(chatsTriggers.agentId, agentId),
		eq(chatsTriggers.groupId, groupId),
		eq(chatsTriggers.kind, "task_comments"),
	);
	const [found] = await db.select().from(chatsTriggers).where(where);
	if (found) return found;
	const [made] = await db
		.insert(chatsTriggers)
		.values({
			agentId,
			groupId,
			kind: "task_comments",
			title: TASK_UPDATES_TITLE,
		})
		.onConflictDoNothing()
		.returning();
	if (made) {
		await publishTrigger(made, now);
		return made;
	}
	const [other] = await db.select().from(chatsTriggers).where(where);
	if (!other) throw new Error("The trigger was not stored");
	return other;
}

export interface EventInput {
	deliveryId: string;
	taskId: string | null;
	title: string;
	subtitle?: string | null;
	url?: string | null;
	payload: Record<string, unknown>;
	byUserId: string | null;
}

/**
 * Stores an event of a trigger: pending, dropped while the trigger is
 * paused, or capped past the Dev's events for the UTC day. Null for a
 * repeat delivery, which is stored once.
 */
export async function recordEvent(
	trigger: TriggerRow,
	input: EventInput,
	now: Date,
): Promise<TriggerEventRow | null> {
	const status: EventStatus = trigger.paused
		? "dropped"
		: (await eventsToday(trigger.agentId, now)) >= DAILY_EVENT_CAP
			? "capped"
			: "pending";
	const [event] = await db
		.insert(chatsTriggerEvents)
		.values({
			triggerId: trigger.id,
			agentId: trigger.agentId,
			deliveryId: input.deliveryId,
			taskId: input.taskId,
			title: input.title,
			subtitle: input.subtitle ?? null,
			url: input.url ?? null,
			payload: input.payload,
			byUserId: input.byUserId,
			status,
			receivedAt: now,
		})
		.onConflictDoNothing()
		.returning();
	return event ?? null;
}
