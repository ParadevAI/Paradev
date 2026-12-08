import { CLOUD_WORKSPACE_FALLBACK_NAME } from "@superset/shared/cloud-workspace-status";
import type { CloudWorkspaceRow } from "@/hooks/useCloudWorkspaces";

export function provisioningRow({
	id,
	organizationId,
	environmentId,
	branch,
	prompt,
	now,
}: {
	id: string;
	organizationId: string;
	environmentId: string;
	branch: string | null;
	prompt: string | null;
	now: Date;
}): CloudWorkspaceRow {
	return {
		id,
		organizationId,
		name: CLOUD_WORKSPACE_FALLBACK_NAME,
		branch: "",
		baseBranch: branch ?? "",
		provider: "vercel",
		providerSandboxId: "",
		sandboxUrl: null,
		status: "provisioning",
		visibility: "org",
		environmentId,
		hostVersion: null,
		bootAgentCredentialDigest: null,
		agentStatus: null,
		agentStatusAt: null,
		prompt,
		description: null,
		projectId: null,
		deletedAt: null,
		usageStopAt: null,
		sandboxExpiresAt: null,
		sandboxSessionId: null,
		machineSize: null,
		createdByUserId: null,
		failureReason: null,
		failedAt: null,
		workspaceDrive: null,
		createdAt: now,
		updatedAt: now,
		createdBy: null,
		presence: [],
		tags: [],
	};
}
