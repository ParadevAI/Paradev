import { db } from "@superset/db/client";
import { environments } from "@superset/db/schema";
import { and, eq, isNull } from "drizzle-orm";
import { deleteSandbox } from "../../lib/sandbox";

/** Returns false when the environment was already archived. */
export async function archiveEnvironment(id: string): Promise<boolean> {
	const environment = await db.query.environments.findFirst({
		where: eq(environments.id, id),
		columns: { sourceKind: true, sourceRef: true },
	});
	if (!environment) return false;
	// A golden is one environment's alone, and an archived environment never
	// forks from it again. It goes first: an archived row would hide a golden
	// whose delete failed, and it would bill storage forever.
	if (environment.sourceKind === "fork") {
		await deleteSandbox(environment.sourceRef);
	}
	const archived = await db
		.update(environments)
		.set({ archivedAt: new Date() })
		.where(and(eq(environments.id, id), isNull(environments.archivedAt)))
		.returning({ id: environments.id });
	return archived.length > 0;
}
