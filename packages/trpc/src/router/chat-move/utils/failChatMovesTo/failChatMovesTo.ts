import { db } from "@superset/db/client";
import { cloudWorkspaces } from "@superset/db/schema";
import { isLiveCloudWorkspaceStatus } from "@superset/shared/cloud-workspace-status";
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
	workspace: { id: string; organizationId: string; providerSandboxId?: string },
	error: string,
): Promise<void> {
	const { organizationId, id, providerSandboxId } = workspace;
	// Take the move IDs before checking the box. An undo can land during either request.
	const { ids, emptyWorkspaceMoveIds = [] } = await callMoves(organizationId, {
		op: "pendingInto",
		toWorkspaceId: id,
		includeInFlight: true,
	});
	if (!ids.length && !emptyWorkspaceMoveIds.length) return;
	if (providerSandboxId !== undefined) {
		const current = await db.query.cloudWorkspaces.findFirst({
			where: eq(cloudWorkspaces.id, id),
			columns: { status: true, providerSandboxId: true },
		});
		if (
			current &&
			(current.providerSandboxId !== providerSandboxId ||
				isLiveCloudWorkspaceStatus(current.status))
		) {
			return;
		}
	}
	await Promise.all([
		...ids.map((moveId) =>
			callMoves(organizationId, { op: "fail", id: moveId, error }),
		),
		...emptyWorkspaceMoveIds.map((workspaceMoveId) =>
			callMoves(organizationId, {
				op: "abandon",
				workspaceMoveId,
				withDestination: true,
				error,
			}),
		),
	]);
}
