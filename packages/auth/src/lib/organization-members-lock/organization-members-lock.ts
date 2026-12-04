import { dbWs } from "@superset/db/client";
import { sql } from "drizzle-orm";

type Transaction = Parameters<Parameters<typeof dbWs.transaction>[0]>[0];

// better-auth inserts the member on its own connection; it commits before `tx` ends and frees the lock.
export async function lockOrganizationMembers(
	tx: Transaction,
	organizationId: string,
): Promise<void> {
	await tx.execute(
		sql`select pg_advisory_xact_lock(hashtextextended(${`organization-members:${organizationId}`}, 0))`,
	);
}

export function withOrganizationMembersLock<T>(
	organizationId: string,
	add: () => Promise<T>,
): Promise<T> {
	return dbWs.transaction(async (tx) => {
		await lockOrganizationMembers(tx, organizationId);
		return add();
	});
}
