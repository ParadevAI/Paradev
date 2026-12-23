import { db } from "@superset/db/client";
import { automationEvents, automationRuns } from "@superset/db/schema";
import { eq, sql } from "drizzle-orm";

/** The run row columns that identify the cause, in either shape. */
export type RunCause = {
	scheduledFor: Date | null;
	triggerId: string | null;
	eventId: string | null;
};

/** What caused a run: a schedule with a due minute, or a matched event. */
export type DispatchCause =
	| { scheduledFor: Date; triggerId?: string; trigger?: null }
	| {
			scheduledFor?: null;
			triggerId?: null;
			trigger: { triggerId: string; eventId: string };
	  };

export function runCause(opts: DispatchCause): RunCause {
	if (opts.trigger) {
		return {
			scheduledFor: null,
			triggerId: opts.trigger.triggerId,
			eventId: opts.trigger.eventId,
		};
	}
	return {
		scheduledFor: opts.scheduledFor,
		triggerId: opts.triggerId ?? null,
		eventId: null,
	};
}

/**
 * The partial unique index a run of this shape can collide on:
 * automation_runs_schedule_dedup_idx for scheduled runs,
 * automation_runs_event_dedup_idx for event runs. Postgres only matches
 * ON CONFLICT against an index whose predicate the target clause repeats,
 * so the two shapes need different targets, not one that names both.
 */
export function runDedupTarget(cause: RunCause) {
	return cause.eventId !== null
		? {
				target: [automationRuns.triggerId, automationRuns.eventId],
				where: sql`${automationRuns.eventId} IS NOT NULL`,
			}
		: {
				target: [automationRuns.automationId, automationRuns.scheduledFor],
				where: sql`${automationRuns.scheduledFor} IS NOT NULL`,
			};
}

export async function causeEvent(cause: RunCause) {
	if (!cause.eventId) return null;
	return (
		(await db.query.automationEvents.findFirst({
			where: eq(automationEvents.id, cause.eventId),
			columns: {
				provider: true,
				eventType: true,
				title: true,
				url: true,
				actorLogin: true,
				ref: true,
				repositoryId: true,
				resourceKey: true,
				payload: true,
				receivedAt: true,
			},
		})) ?? null
	);
}
