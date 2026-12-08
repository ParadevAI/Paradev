import { db } from "@superset/db/client";
import {
	agentSessions,
	automationRuns,
	cloudWorkspaces,
} from "@superset/db/schema";
import { and, eq, lt, lte, notExists, sql } from "drizzle-orm";

function startOfUtcDay(at: Date): Date {
	return new Date(
		Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate()),
	);
}

/**
 * Deleted workspaces count. A run or Dev session that existed before a workspace
 * started it; one that came later only reuses it. Nothing marks a workspace an
 * agent made over MCP or the CLI, or a Dev box its session let go of, so those count.
 */
export async function priorCloudWorkspaceDays(
	userId: string,
	createdAt: Date,
): Promise<number> {
	const [row] = await db
		.select({
			days: sql<number>`count(distinct (${cloudWorkspaces.createdAt} at time zone 'UTC')::date)::int`,
		})
		.from(cloudWorkspaces)
		.where(
			and(
				eq(cloudWorkspaces.createdByUserId, userId),
				lt(cloudWorkspaces.createdAt, startOfUtcDay(createdAt)),
				notExists(
					db
						.select({ id: automationRuns.id })
						.from(automationRuns)
						.where(
							and(
								eq(automationRuns.cloudWorkspaceId, cloudWorkspaces.id),
								lte(automationRuns.createdAt, cloudWorkspaces.createdAt),
							),
						),
				),
				notExists(
					db
						.select({ id: agentSessions.id })
						.from(agentSessions)
						.where(
							and(
								eq(agentSessions.cloudWorkspaceId, cloudWorkspaces.id),
								lte(agentSessions.createdAt, cloudWorkspaces.createdAt),
							),
						),
				),
			),
		);
	return row?.days ?? 0;
}
