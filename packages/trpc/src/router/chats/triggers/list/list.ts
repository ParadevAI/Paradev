import { db } from "@superset/db/client";
import {
	chatsTriggerBatches,
	chatsTriggerEvents,
	chatsTriggers,
	tasks,
	users,
} from "@superset/db/schema";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import type { z } from "zod";
import { BoxRequestError } from "../../turns/box-auth";
import { triggerActivity } from "../../turns/session-messages";
import { eventsToday } from "../../turns/trigger-store";
import { decodeListCursor, encodeListCursor } from "./cursor";
import type {
	DevTrigger,
	devTriggerEventsQuery,
	TriggerEventListItem,
	TriggerListPage,
} from "./schema";

/** The Dev's triggers in the chat, oldest first, each with what its background session does. */
export async function devTriggers(
	agentId: string,
	groupId: string,
	now: Date,
): Promise<DevTrigger[]> {
	const [rows, today] = await Promise.all([
		db
			.select()
			.from(chatsTriggers)
			.where(
				and(
					eq(chatsTriggers.agentId, agentId),
					eq(chatsTriggers.groupId, groupId),
				),
			)
			.orderBy(asc(chatsTriggers.createdAt)),
		eventsToday(agentId, now),
	]);
	return Promise.all(
		rows.map(async (trigger) => ({
			id: trigger.id,
			kind: trigger.kind,
			title: trigger.title,
			instructions: trigger.instructions,
			paused: trigger.paused,
			eventsToday: today,
			...(await triggerActivity(trigger.id, now)),
		})),
	);
}

/**
 * The events of the Dev's triggers in the chat, newest first, a page at a time. Reads at most one page per trigger,
 * each from the (trigger, received at, id) index, then merges them; a Dev has few triggers in a chat.
 */
export async function devTriggerEvents(
	agentId: string,
	groupId: string,
	query: z.output<typeof devTriggerEventsQuery>,
): Promise<TriggerListPage<TriggerEventListItem>> {
	const ofDev = and(
		eq(chatsTriggers.agentId, agentId),
		eq(chatsTriggers.groupId, groupId),
	);
	if (query.trigger) {
		const [found] = await db
			.select({ id: chatsTriggers.id })
			.from(chatsTriggers)
			.where(and(ofDev, eq(chatsTriggers.id, query.trigger)));
		if (!found)
			throw new BoxRequestError(
				404,
				"not_found",
				`No trigger ${query.trigger} of yours in this chat. \`dev triggers\` lists them.`,
			);
	}
	const keyset = query.cursor ? decodeListCursor(query.cursor) : null;
	if (query.cursor && !keyset)
		throw new BoxRequestError(
			400,
			"invalid",
			"That cursor could not be read. Leave it out to start from the newest events.",
		);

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
				query.status ? eq(chatsTriggerEvents.status, query.status) : undefined,
				keyset
					? sql`(${chatsTriggerEvents.receivedAt}, ${chatsTriggerEvents.id}) < (${keyset.at}::timestamptz, ${keyset.id}::uuid)`
					: undefined,
			),
		)
		.orderBy(desc(chatsTriggerEvents.receivedAt), desc(chatsTriggerEvents.id))
		.limit(query.limit + 1)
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
				ofDev,
				query.trigger ? eq(chatsTriggers.id, query.trigger) : undefined,
			),
		)
		.orderBy(desc(perTrigger.receivedAt), desc(perTrigger.id))
		.limit(query.limit + 1);

	const page = rows.slice(0, query.limit);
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
			rows.length > query.limit && last
				? encodeListCursor({ at: last.receivedAtCursor, id: last.id })
				: null,
	};
}
