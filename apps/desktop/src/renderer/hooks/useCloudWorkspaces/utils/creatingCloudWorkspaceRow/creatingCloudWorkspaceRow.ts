import { CLOUD_WORKSPACE_FALLBACK_NAME } from "@superset/shared/cloud-workspace-status";
import type { RouterInputs, RouterOutputs } from "@superset/trpc";

type CloudWorkspaceRow = RouterOutputs["cloudWorkspace"]["list"][number];

/** The row a create will answer, shown while the create is still in flight. */
export function creatingCloudWorkspaceRow(
	input: RouterInputs["cloudWorkspace"]["create"] & { id: string },
	createdAt: Date,
): CloudWorkspaceRow {
	return {
		id: input.id,
		organizationId: input.organizationId,
		name: input.name ?? CLOUD_WORKSPACE_FALLBACK_NAME,
		branch: "",
		baseBranch: input.branch ?? "",
		provider: "vercel",
		providerSandboxId: "",
		sandboxUrl: null,
		status: "provisioning",
		visibility: "org",
		environmentId: input.environmentId,
		hostVersion: null,
		bootAgentCredentialDigest: null,
		agentStatus: null,
		agentStatusAt: null,
		prompt: input.typedPrompt ?? input.prompt ?? null,
		description: null,
		projectId: null,
		deletedAt: null,
		usageStopAt: null,
		sandboxExpiresAt: null,
		sandboxSessionId: null,
		machineSize: input.machineSize ?? null,
		createdByUserId: null,
		failureReason: null,
		failedAt: null,
		workspaceDrive: null,
		createdAt,
		updatedAt: createdAt,
		createdBy: null,
		presence: [],
		tags: input.tags ?? [],
	};
}
