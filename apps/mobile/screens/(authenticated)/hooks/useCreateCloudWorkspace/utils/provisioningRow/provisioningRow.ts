import { CLOUD_WORKSPACE_FALLBACK_NAME } from "@superset/shared/cloud-workspace-status";
import type { CloudWorkspaceRow } from "@/hooks/useCloudWorkspaces";

export function provisioningRow({
	id,
	organizationId,
	environmentId,
	name = CLOUD_WORKSPACE_FALLBACK_NAME,
	branch,
	prompt,
}: {
	id: string;
	organizationId: string;
	environmentId: string;
	name?: string;
	branch: string | null;
	prompt: string | null;
}): CloudWorkspaceRow {
	const now = new Date();
	return {
		id,
		organizationId,
		name,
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
		version: 1,
		createdAt: now,
		updatedAt: now,
		createdBy: null,
		presence: [],
		tags: [],
	};
}
