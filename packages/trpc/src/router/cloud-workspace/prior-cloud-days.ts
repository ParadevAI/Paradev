import { db } from "@superset/db/client";
import {
	agentSessions,
	automationRuns,
	cloudWorkspaces,
} from "@superset/db/schema";
import { and, eq, lt, notExists, sql } from "drizzle-orm";

function startOfUtcDay(at: Date): Date {
	return new Date(
		Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate()),
	);
}

/** Deleted workspaces count. A workspace with an agent session was started by a Dev. */
export async function priorCloudWorkspaceDays(
	userId: string,
	now: Date = new Date(),
): Promise<number> {
	const [row] = await db
		.select({
			days: sql<number>`count(distinct (${cloudWorkspaces.createdAt} at time zone 'UTC')::date)::int`,
		})
		.from(cloudWorkspaces)
		.where(
			and(
				eq(cloudWorkspaces.createdByUserId, userId),
				lt(cloudWorkspaces.createdAt, startOfUtcDay(now)),
				notExists(
					db
						.select({ id: automationRuns.id })
						.from(automationRuns)
						.where(eq(automationRuns.cloudWorkspaceId, cloudWorkspaces.id)),
				),
				notExists(
					db
						.select({ id: agentSessions.id })
						.from(agentSessions)
						.where(eq(agentSessions.cloudWorkspaceId, cloudWorkspaces.id)),
				),
			),
		);
	return row?.days ?? 0;
}
