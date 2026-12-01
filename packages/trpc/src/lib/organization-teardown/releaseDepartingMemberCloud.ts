import { db } from "@superset/db/client";
import { cloudWorkspaces, environments } from "@superset/db/schema";
import { and, eq, isNull } from "drizzle-orm";
import { archiveCloudWorkspace } from "../../router/cloud-workspace/archive";
import { createConcurrencyLimit } from "../../router/cloud-workspace/concurrency-limit";
import { requeueReapDelete } from "../../router/cloud-workspace/reap";
import { archiveEnvironment } from "../../router/environment/archive";
import { isProductionDeployment } from "../sandbox/environment-build/deployment";

const CONCURRENCY = 10;

/**
 * For an organization that stays: archives the person's cloud workspaces
 * there, so the reap stops and later deletes their boxes, and their personal
 * environments, which nobody else can open. The rest stays with the
 * organization. A workspace already archived gets its delete queued again,
 * since an archive whose cleanup failed looks the same as one that worked.
 */
export async function releaseDepartingMemberCloud(
	organizationId: string,
	userId: string,
): Promise<void> {
	if (!isProductionDeployment()) return;
	const workspaces = await db
		.select({
			id: cloudWorkspaces.id,
			organizationId: cloudWorkspaces.organizationId,
			status: cloudWorkspaces.status,
			provider: cloudWorkspaces.provider,
			providerSandboxId: cloudWorkspaces.providerSandboxId,
			sandboxSessionId: cloudWorkspaces.sandboxSessionId,
			deletedAt: cloudWorkspaces.deletedAt,
		})
		.from(cloudWorkspaces)
		.where(
			and(
				eq(cloudWorkspaces.organizationId, organizationId),
				eq(cloudWorkspaces.createdByUserId, userId),
			),
		);
	const limit = createConcurrencyLimit(CONCURRENCY);
	const results = await Promise.allSettled(
		workspaces.map((workspace) =>
			limit(async () => {
				if (workspace.status !== "archived") {
					await archiveCloudWorkspace(
						workspace,
						{ kind: "system" },
						"account_purge",
					);
				} else if (workspace.provider === "vercel" && workspace.deletedAt) {
					await requeueReapDelete({
						cloudWorkspaceId: workspace.id,
						archivedAt: workspace.deletedAt.toISOString(),
					});
				}
			}),
		),
	);
	const failures = results.flatMap((result) =>
		result.status === "rejected" ? [result.reason] : [],
	);
	if (failures.length > 0) {
		throw new AggregateError(
			failures,
			`${failures.length} cloud workspaces of ${userId} in ${organizationId} not released`,
		);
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
