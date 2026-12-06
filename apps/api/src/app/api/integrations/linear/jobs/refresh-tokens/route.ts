import { db } from "@superset/db/client";
import { connections } from "@superset/db/schema";
import { refreshLinearToken } from "@superset/trpc/integrations/linear";
import { syncingOrganizationIds } from "@superset/trpc/sync-policy";
import { and, eq, isNotNull, isNull, lt, sql } from "drizzle-orm";
import { verifyQstashRequest } from "@/lib/verifyQstash";

export async function refreshLinearTokens(): Promise<Response> {
	const expiring = await db
		.select({ id: connections.id, organizationId: connections.organizationId })
		.from(connections)
		.where(
			and(
				eq(connections.connector, "linear"),
				isNull(connections.disconnectedAt),
				isNotNull(connections.refreshToken),
				lt(connections.tokenExpiresAt, sql`now() + interval '90 minutes'`),
			),
		);
	// A connection whose deliveries the webhook drops has nothing to keep fresh.
	const syncing = await syncingOrganizationIds(
		expiring.map((connection) => connection.organizationId),
	);
	const stale = expiring.filter((connection) =>
		syncing.has(connection.organizationId),
	);

	const results = await Promise.allSettled(
		stale.map(async (connection) => {
			try {
				await refreshLinearToken(connection.id);
				return { id: connection.id, ok: true };
			} catch (error) {
				console.error(
					`[linear-refresh-cron] failed for ${connection.id}:`,
					error,
				);
				return { id: connection.id, ok: false };
			}
		}),
	);

	const succeeded = results.filter(
		(result) => result.status === "fulfilled" && result.value.ok,
	).length;

	return Response.json({ candidates: stale.length, succeeded });
}

export async function POST(request: Request): Promise<Response> {
	const rejected = await verifyQstashRequest(
		request,
		await request.text(),
		"/api/integrations/linear/jobs/refresh-tokens",
	);
	return rejected ?? refreshLinearTokens();
}
