import { db } from "@superset/db/client";
import {
	chatsAgents,
	chatsGroupMembers,
	chatsGroups,
	chatsTriggerBatches,
	chatsTriggerEvents,
	chatsTriggers,
	members,
	tasks,
	users,
} from "@superset/db/schema";
import { TRPCError } from "@trpc/server";
import { and, desc, eq, gte, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import { eventsToday } from "../../turns/trigger-store";
import { decodeListCursor, encodeListCursor } from "./cursor";
import type {
	TriggerEventListItem,
	TriggerListItem,
	TriggerListPage,
	triggerEventsListInputSchema,
	triggersListInputSchema,
} from "./schema";

const notFound = (message: string) =>
	new TRPCError({ code: "NOT_FOUND", message });

function keysetOf(cursor: string | undefined) {
	if (!cursor) return null;
	const keyset = decodeListCursor(cursor);
	if (!keyset) {
		throw new TRPCError({
			code: "BAD_REQUEST",
			message:
				"That cursor could not be read. Drop it to start from the first page.",
		});
	}
	return keyset;
}

/** A chat of the organization the person is in, else "not found". */
async function assertChatMember(
	userId: string,
	organizationId: string,
	groupId: string,
) {
	const [row] = await db
		.select({ groupId: chatsGroupMembers.groupId })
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
				eq(chatsGroups.organizationId, organizationId),
			),
		);
	if (!row) throw notFound("Chat not found");
}

export async function listTriggers(
	userId: string,
	input: z.output<typeof triggersListInputSchema>,
	now: Date,
): Promise<TriggerListPage<TriggerListItem>> {
	if (input.groupId) {
		await assertChatMember(userId, input.organizationId, input.groupId);
	}
	const keyset = keysetOf(input.cursor);
	const filters: (SQL | undefined)[] = [
		eq(chatsGroups.organizationId, input.organizationId),
		input.groupId ? eq(chatsTriggers.groupId, input.groupId) : undefined,
		input.devId ? eq(chatsTriggers.agentId, input.devId) : undefined,
		input.paused !== undefined
			? eq(chatsTriggers.paused, input.paused)
			: undefined,
		keyset
			? sql`(${chatsTriggers.createdAt}, ${chatsTriggers.id}) < (${keyset.at}::timestamptz, ${keyset.id}::uuid)`
			: undefined,
	];
	const rows = await db
		.select({
			trigger: chatsTriggers,
			createdAtCursor: sql<string>`${chatsTriggers.createdAt}::text`,
			chatTitle: chatsGroups.title,
			devName: chatsAgents.name,
		})
		.from(chatsTriggers)
		.innerJoin(chatsGroups, eq(chatsGroups.id, chatsTriggers.groupId))
		.innerJoin(
			chatsGroupMembers,
			and(
				eq(chatsGroupMembers.groupId, chatsTriggers.groupId),
				eq(chatsGroupMembers.userId, userId),
			),
		)
		.innerJoin(
			members,
			and(
				eq(members.organizationId, chatsGroups.organizationId),
				eq(members.userId, userId),
			),
		)
		.innerJoin(chatsAgents, eq(chatsAgents.id, chatsTriggers.agentId))
		.where(and(...filters))
		.orderBy(desc(chatsTriggers.createdAt), desc(chatsTriggers.id))
		.limit(input.limit + 1);
	const page = rows.slice(0, input.limit);
	const today = new Map<string, number>();
	for (const agentId of new Set(page.map((row) => row.trigger.agentId))) {
		today.set(agentId, await eventsToday(agentId, now));
	}
	const last = page.at(-1);
	return {
		items: page.map(({ trigger, chatTitle, devName }) => ({
			id: trigger.id,
			kind: trigger.kind,
			title: trigger.title,
			instructions: trigger.instructions,
			paused: trigger.paused,
			chat: { id: trigger.groupId, title: chatTitle },
			dev: { id: trigger.agentId, name: devName },
			eventsToday: today.get(trigger.agentId) ?? 0,
			createdAt: trigger.createdAt.toISOString(),
		})),
		nextCursor:
			rows.length > input.limit && last
				? encodeListCursor({ at: last.createdAtCursor, id: last.trigger.id })
				: null,
	};
}

/**
 * Reads at most one page of events per trigger of the chat, each from the
 * (trigger, received at, id) index, then merges them; a chat has few triggers.
 */
export async function listTriggerEvents(
	userId: string,
	input: z.output<typeof triggerEventsListInputSchema>,
): Promise<TriggerListPage<TriggerEventListItem>> {
	let groupId = input.groupId;
	if (input.triggerId) {
		const [found] = await db
			.select({ groupId: chatsTriggers.groupId })
			.from(chatsTriggers)
			.where(eq(chatsTriggers.id, input.triggerId));
		if (!found || (groupId && found.groupId !== groupId)) {
			throw notFound("Trigger not found");
		}
		groupId = found.groupId;
	}
	if (!groupId) throw notFound("Chat not found");
	await assertChatMember(userId, input.organizationId, groupId);
	const keyset = keysetOf(input.cursor);

	const perTrigger = db
		.select({
			id: chatsTriggerEvents.id,
			triggerId: chatsTriggerEvents.triggerId,
			title: chatsTriggerEvents.title,
			subtitle: chatsTriggerEvents.subtitle,
			status: chatsTriggerEvents.status,
			action: chatsTriggerEvents.action,
			taskId: chatsTriggerEvents.taskId,
			byUserId: chatsTriggerEvents.byUserId,
			batchId: chatsTriggerEvents.batchId,
			receivedAt: chatsTriggerEvents.receivedAt,
			receivedAtCursor: sql<string>`${chatsTriggerEvents.receivedAt}::text`.as(
				"received_at_cursor",
			),
		})
		.from(chatsTriggerEvents)
		.where(
			and(
				sql`${chatsTriggerEvents.triggerId} = ${chatsTriggers.id}`,
				input.status ? eq(chatsTriggerEvents.status, input.status) : undefined,
				input.since
					? gte(chatsTriggerEvents.receivedAt, new Date(input.since))
					: undefined,
				keyset
					? sql`(${chatsTriggerEvents.receivedAt}, ${chatsTriggerEvents.id}) < (${keyset.at}::timestamptz, ${keyset.id}::uuid)`
					: undefined,
			),
		)
		.orderBy(desc(chatsTriggerEvents.receivedAt), desc(chatsTriggerEvents.id))
		.limit(input.limit + 1)
		.as("event");

	const rows = await db
		.select({
			id: perTrigger.id,
			triggerId: perTrigger.triggerId,
			title: perTrigger.title,
			subtitle: perTrigger.subtitle,
			status: perTrigger.status,
			action: perTrigger.action,
			taskId: perTrigger.taskId,
			byUserId: perTrigger.byUserId,
			batchId: perTrigger.batchId,
			receivedAt: perTrigger.receivedAt,
			receivedAtCursor: perTrigger.receivedAtCursor,
			batchOutcome: chatsTriggerBatches.outcome,
			taskSlug: tasks.slug,
			taskTitle: tasks.title,
			byName: users.name,
		})
		.from(chatsTriggers)
		.innerJoinLateral(perTrigger, sql`true`)
		.leftJoin(
			chatsTriggerBatches,
			eq(chatsTriggerBatches.id, perTrigger.batchId),
		)
		.leftJoin(tasks, eq(tasks.id, perTrigger.taskId))
		.leftJoin(users, eq(users.id, perTrigger.byUserId))
		.where(
			and(
				eq(chatsTriggers.groupId, groupId),
				input.triggerId ? eq(chatsTriggers.id, input.triggerId) : undefined,
			),
		)
		.orderBy(desc(perTrigger.receivedAt), desc(perTrigger.id))
		.limit(input.limit + 1);

	const page = rows.slice(0, input.limit);
	const last = page.at(-1);
	return {
		items: page.map(
			({ batchOutcome, taskSlug, taskTitle, byName, ...event }) => ({
				id: event.id,
				triggerId: event.triggerId,
				title: event.title,
				subtitle: event.subtitle,
				status: event.status,
				action: event.action,
				task:
					event.taskId && taskTitle !== null
						? { id: event.taskId, slug: taskSlug ?? "", title: taskTitle }
						: null,
				by:
					event.byUserId && byName !== null
						? { id: event.byUserId, name: byName }
						: null,
				receivedAt: event.receivedAt.toISOString(),
				batchId: event.batchId,
				batchOutcome: event.batchId ? batchOutcome : null,
			}),
		),
		nextCursor:
			rows.length > input.limit && last
				? encodeListCursor({ at: last.receivedAtCursor, id: last.id })
				: null,
	};
}
