import { publishCloudWorkspaceJob } from "../../router/cloud-workspace/jobs";
import { teardownOrganizationCloud } from "./teardownOrganizationCloud";

export const ORGANIZATION_TEARDOWN_JOB_PATH =
	"/api/organizations/jobs/teardown";

/** Cloudflare returns 524 after ~100 s of silence and QStash then retries. */
const JOB_BUDGET_MS = 60_000;

export interface OrganizationTeardownJob {
	organizationId: string;
}

/**
 * Deletes the organization's cloud data within `budgetMs`. Returns `queued`
 * when some is left: the rest continues in a job, and the caller must keep
 * the organization row until a later call returns `done`.
 */
export async function deleteOrganizationCloud(
	organizationId: string,
	budgetMs: number,
): Promise<"done" | "queued"> {
	const outcome = await teardownOrganizationCloud(organizationId, {
		deadline: Date.now() + budgetMs,
	});
	if (outcome === "done") return "done";
	await publishCloudWorkspaceJob<OrganizationTeardownJob>({
		path: ORGANIZATION_TEARDOWN_JOB_PATH,
		body: { organizationId },
		runLocally: runOrganizationTeardownJob,
	});
	return "queued";
}

export function runOrganizationTeardownJob({
	organizationId,
}: OrganizationTeardownJob): Promise<"done" | "queued"> {
	return deleteOrganizationCloud(organizationId, JOB_BUDGET_MS);
}
