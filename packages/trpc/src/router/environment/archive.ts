import { db } from "@superset/db/client";
import { environments } from "@superset/db/schema";
import { and, eq, isNull } from "drizzle-orm";
import { deleteSandbox } from "../../lib/sandbox";

/** Returns false when the environment was already archived. */
export async function archiveEnvironment(id: string): Promise<boolean> {
	const [archived] = await db
		.update(environments)
		.set({ archivedAt: new Date() })
		.where(and(eq(environments.id, id), isNull(environments.archivedAt)))
		.returning({
			sourceKind: environments.sourceKind,
			sourceRef: environments.sourceRef,
		});
	// A golden is one environment's alone, and an archived environment
	// never forks from it again; without this it bills storage forever.
	if (archived?.sourceKind === "fork") {
		await deleteSandbox(archived.sourceRef);
	}
	return archived !== undefined;
}
