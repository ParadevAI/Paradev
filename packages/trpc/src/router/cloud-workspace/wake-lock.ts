import { dbWs } from "@superset/db/client";
import { sql } from "drizzle-orm";

const wakeLock = (cloudWorkspaceId: string) =>
	sql`hashtext(${`wake:${cloudWorkspaceId}`})`;

/** Runs `wake` while no other wake of this workspace runs; a second caller waits for the first. */
export function oneWakeAtATime<T>(
	cloudWorkspaceId: string,
	wake: () => Promise<T>,
): Promise<T> {
	return dbWs.transaction(async (tx) => {
		await tx.execute(
			sql`select pg_advisory_xact_lock(${wakeLock(cloudWorkspaceId)})`,
		);
		return wake();
	});
}

export async function isWaking(cloudWorkspaceId: string): Promise<boolean> {
	return dbWs.transaction(async (tx) => {
		const { rows } = await tx.execute<{ free: boolean }>(
			sql`select pg_try_advisory_xact_lock(${wakeLock(cloudWorkspaceId)}) as free`,
		);
		return !rows[0]?.free;
	});
}
