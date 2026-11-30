import { db } from "@superset/db/client";
import { cloudWorkspaces, environments } from "@superset/db/schema";
import { and, eq, isNull, ne } from "drizzle-orm";
import { archiveCloudWorkspace } from "../../router/cloud-workspace/archive";
import { archiveEnvironment } from "../../router/environment/archive";

/**
 * For an organization that stays: archives the person's cloud workspaces
 * there, so the reap stops and later deletes their boxes, and their personal
 * environments, which nobody else can open. The rest stays with the
 * organization.
 */
export async function releaseDepartingMemberCloud(
	organizationId: string,
	userId: string,
): Promise<void> {
	const workspaces = await db
		.select({
			id: cloudWorkspaces.id,
			organizationId: cloudWorkspaces.organizationId,
			status: cloudWorkspaces.status,
			provider: cloudWorkspaces.provider,
			providerSandboxId: cloudWorkspaces.providerSandboxId,
			sandboxSessionId: cloudWorkspaces.sandboxSessionId,
		})
		.from(cloudWorkspaces)
		.where(
			and(
				eq(cloudWorkspaces.organizationId, organizationId),
				eq(cloudWorkspaces.createdByUserId, userId),
				ne(cloudWorkspaces.status, "archived"),
			),
		);
	for (const workspace of workspaces) {
		await archiveCloudWorkspace(workspace, { kind: "system" }, "account_purge");
	}

	const personal = await db
		.select({ id: environments.id })
		.from(environments)
		.where(
			and(
				eq(environments.organizationId, organizationId),
				eq(environments.scope, "personal"),
				eq(environments.createdByUserId, userId),
				isNull(environments.archivedAt),
			),
		);
	for (const environment of personal) {
		await archiveEnvironment(environment.id);
	}
}
