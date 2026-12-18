import type {
	ApiTrigger,
	ApiTriggerBatch,
	ApiTriggerEvent,
} from "@superset/chats-sync";
import { db } from "@superset/db/client";
import {
	chatsAgents,
	chatsTriggerBatches,
	chatsTriggerEvents,
	chatsTriggers,
} from "@superset/db/schema";
import { TRPCError } from "@trpc/server";
import { and, asc, desc, eq, gt, gte, inArray, isNull, or } from "drizzle-orm";
import { z } from "zod";
import {
	batchView,
	eventsToday,
	eventView,
	publishTrigger,
	triggerView,
} from "../turns/trigger-store";

/** A trigger change as the API takes it: the client's TriggerPatch. A built-in trigger changes only its pause and instructions. */
export const triggerPatchSchema = z.object({
	title: z.string().optional(),
	instructions: z.string().max(4_000).optional(),
	config: z
		.record(z.string(), z.union([z.string(), z.number(), z.boolean()]))
		.optional(),
	paused: z.boolean().optional(),
});

const BATCHES_MAX = 200;

const notFound = (message: string) =>
	new TRPCError({ code: "NOT_FOUND", message });

/** The chat's triggers, each with its Dev's events today. */
export async function groupTriggers(
	groupId: string,
	now: Date,
): Promise<ApiTrigger[]> {
	const rows = await db
		.select()
		.from(chatsTriggers)
		.where(eq(chatsTriggers.groupId, groupId))
		.orderBy(asc(chatsTriggers.createdAt));
	return Promise.all(
		rows.map(async (row) =>
			triggerView(row, await eventsToday(row.agentId, now)),
		),
	);
}

/** Batches that took events, oldest first; from `since` when given, else the latest 200. */
export async function groupTriggerBatches(
	groupIds: string[],
	since?: Map<string, Date>,
): Promise<ApiTriggerBatch[]> {
	if (groupIds.length === 0) return [];
	const rows = await db
		.select()
		.from(chatsTriggerBatches)
		.where(
			and(
				inArray(chatsTriggerBatches.groupId, groupIds),
				gt(chatsTriggerBatches.count, 0),
				since && since.size > 0
					? or(
							...[...since].map(([groupId, at]) =>
								and(
									eq(chatsTriggerBatches.groupId, groupId),
									gte(chatsTriggerBatches.createdAt, at),
								),
							),
						)
					: undefined,
			),
		)
		.orderBy(desc(chatsTriggerBatches.createdAt))
		.limit(BATCHES_MAX);
	return rows.reverse().map(batchView);
}

/** The events one batch of the chat took, oldest first. */
export async function triggerBatchEvents(
	groupId: string,
	batchId: string,
): Promise<ApiTriggerEvent[]> {
	const rows = await db
		.select({ event: chatsTriggerEvents })
		.from(chatsTriggerEvents)
		.innerJoin(
			chatsTriggerBatches,
			eq(chatsTriggerBatches.id, chatsTriggerEvents.batchId),
		)
		.where(
			and(
				eq(chatsTriggerEvents.batchId, batchId),
				eq(chatsTriggerBatches.groupId, groupId),
			),
		)
		.orderBy(asc(chatsTriggerEvents.receivedAt), asc(chatsTriggerEvents.id));
	return rows.map(({ event }) => eventView(event));
}

/**
 * Pauses a trigger or changes its instructions. Pausing drops the events
 * that wait, as it drops those that come while paused. `assertMember` answers
 * "not found" to anyone outside its chat. In the chat, anyone may change a
 * group's Dev's trigger; a Dev with an owner acts with its owner's access,
 * so only the owner may change its trigger.
 */
async function dropWaitingEvents(triggerId: string) {
	await db
		.update(chatsTriggerEvents)
		.set({ status: "dropped" })
		.where(
			and(
				eq(chatsTriggerEvents.triggerId, triggerId),
				eq(chatsTriggerEvents.status, "pending"),
				isNull(chatsTriggerEvents.batchId),
			),
		);
}

export async function updateTrigger(
	userId: string,
	triggerId: string,
	patch: z.output<typeof triggerPatchSchema>,
	assertMember: (userId: string, groupId: string) => Promise<unknown>,
	now: Date,
): Promise<ApiTrigger> {
	const [found] = await db
		.select({ trigger: chatsTriggers, ownerUserId: chatsAgents.ownerUserId })
		.from(chatsTriggers)
		.innerJoin(chatsAgents, eq(chatsAgents.id, chatsTriggers.agentId))
		.where(eq(chatsTriggers.id, triggerId));
	if (!found) throw notFound("Trigger not found");
	await assertMember(userId, found.trigger.groupId);
	if (found.ownerUserId && found.ownerUserId !== userId) {
		throw new TRPCError({
			code: "FORBIDDEN",
			message: "Only the Dev's owner can change this trigger",
		});
	}
	if (
		(patch.title !== undefined && patch.title !== found.trigger.title) ||
		(patch.config !== undefined && Object.keys(patch.config).length > 0)
	) {
		throw new TRPCError({
			code: "BAD_REQUEST",
			message: "A built-in trigger can only be paused or given instructions",
		});
	}
	const [updated] = await db
		.update(chatsTriggers)
		.set({
			...(patch.paused !== undefined ? { paused: patch.paused } : {}),
			...(patch.instructions !== undefined
				? { instructions: patch.instructions.trim() }
				: {}),
			updatedAt: now,
		})
		.where(eq(chatsTriggers.id, triggerId))
		.returning();
	if (!updated) throw notFound("Trigger not found");
	if (patch.paused) await dropWaitingEvents(triggerId);
	await publishTrigger(updated, now);
	return triggerView(updated, await eventsToday(updated.agentId, now));
}
