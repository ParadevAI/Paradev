import { db } from "@superset/db/client";
import { cloudWorkspaces } from "@superset/db/schema";
import { eq } from "drizzle-orm";
import { callMoves } from "../../../../lib/moves";

export async function organizationOf(
	workspaceId: string,
): Promise<string | null> {
	const workspace = await db.query.cloudWorkspaces.findFirst({
		where: eq(cloudWorkspaces.id, workspaceId),
		columns: { organizationId: true },
	});
	return workspace?.organizationId ?? null;
}

/** Fails the moves still running into a cloud workspace that will never answer. */
export async function failChatMovesTo(
	workspaceId: string,
	error: string,
): Promise<void> {
	const organizationId = await organizationOf(workspaceId);
	if (!organizationId) return;
	await callMoves(organizationId, {
		op: "failInto",
		toWorkspaceId: workspaceId,
		error,
	});
}
