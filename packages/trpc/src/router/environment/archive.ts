import { db } from "@superset/db/client";
import { environments } from "@superset/db/schema";
import { and, eq, isNull } from "drizzle-orm";

/**
 * Only a status; the cleanup job deletes an archived environment's goldens.
 * Returns false when the environment was already archived.
 */
export async function archiveEnvironment(id: string): Promise<boolean> {
	const archived = await db
		.update(environments)
		.set({ archivedAt: new Date() })
		.where(and(eq(environments.id, id), isNull(environments.archivedAt)))
		.returning({ id: environments.id });
	return archived.length > 0;
}
