import { db } from "@superset/db/client";
import { automations } from "@superset/db/schema";
import {
	TASK_UPDATES,
	type TriggerEvent,
	type TriggerEventDetail,
	type TriggerEvents,
} from "@superset/dev-runtime/triggers";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import type { BoxClaims } from "../../../turns/box-auth";
import { searchScope } from "../../../turns/chat-search";
import {
	type EventScope,
	type TriggerEventRow,
	triggerEvents,
	triggerEventsById,
} from "../../triggerEvents";
import { sinceTime } from "../../utils/sinceTime";
import { idRange, own, scopeOf } from "../utils/ownScope";
import { invalid, pageOf, parse, refused } from "../utils/refusals";

const eventsQuery = z.object({
	...pageOf(50),
	id: z.string().trim().min(1).optional(),
	since: z.string().trim().min(1).default("1d"),
});

const eventView = (event: TriggerEventRow): TriggerEvent => ({
	id: event.id,
	at: event.at.toISOString(),
	trigger: event.trigger,
	title: event.title,
	from: event.from ?? event.fromId,
	outcome: event.outcome,
	note: event.note,
});

async function ownScope(claims: BoxClaims): Promise<EventScope> {
	const chatIds = await searchScope(claims);
	const rows = await db
		.select({ id: automations.id })
		.from(automations)
		.where(
			and(
				eq(automations.devAgentId, claims.agentId),
				inArray(automations.devGroupId, chatIds),
			),
		);
	return scopeOf(
		claims,
		chatIds,
		rows.map((row) => row.id),
	);
}

export async function listEvents(
	claims: BoxClaims,
	query: unknown = {},
): Promise<TriggerEvents> {
	const { id, since: given, ...page } = parse(eventsQuery, query);
	const since = sinceTime(given, new Date());
	if (!since)
		throw invalid(`since is 30m, 12h, 7d or an ISO time, not "${given}"`);
	const scope = await ownScope(claims);
	const only =
		id === undefined
			? scope
			: id === TASK_UPDATES
				? { ...scope, triggerIds: [] }
				: {
						...scope,
						triggerIds: [(await own(claims, id)).id],
						taskUpdates: false,
					};
	const { events, nextOffset } = await triggerEvents(only, { ...page, since });
	return { events: events.map(eventView), nextOffset };
}

export async function showEvent(
	claims: BoxClaims,
	given: string,
): Promise<TriggerEventDetail> {
	idRange(given);
	const [event, another] = await triggerEventsById(
		await ownScope(claims),
		given.toLowerCase(),
	);
	if (another)
		throw invalid(
			`More than one event starts with "${given}": give more of it`,
		);
	if (!event)
		throw refused(
			404,
			"not_found",
			`No event "${given}" of your triggers here: list them with events`,
		);
	return {
		...eventView(event),
		triggerId: event.triggerId,
		link: event.link,
		messageId: event.messageId,
		run: {
			status: event.run.status,
			startedAt: event.run.startedAt?.toISOString() ?? null,
			endedAt: event.run.endedAt?.toISOString() ?? null,
		},
		content: event.content,
	};
}
