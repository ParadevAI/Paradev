import { db } from "@superset/db/client";
import { cloudWorkspaces } from "@superset/db/schema";
import { eq } from "drizzle-orm";

export async function organizationHasCloudWorkspaces(
	organizationId: string,
): Promise<boolean> {
	const row = await db.query.cloudWorkspaces.findFirst({
		where: eq(cloudWorkspaces.organizationId, organizationId),
		columns: { id: true },
	});
	return row !== undefined;
}
