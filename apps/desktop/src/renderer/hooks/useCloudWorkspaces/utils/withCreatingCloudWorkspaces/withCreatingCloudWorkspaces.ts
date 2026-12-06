import { CLOUD_WORKSPACE_FALLBACK_NAME } from "@superset/shared/cloud-workspace-status";
import type { RouterInputs, RouterOutputs } from "@superset/trpc";

type CloudWorkspaceRow = RouterOutputs["cloudWorkspace"]["list"][number];

export interface CreatingCloudWorkspace {
	input: RouterInputs["cloudWorkspace"]["create"] & { id: string };
	submittedAt: number;
}

/** The organization's creates still in flight, as the rows they will answer, ahead of the listed ones. */
export function withCreatingCloudWorkspaces(
	listed: CloudWorkspaceRow[] | undefined,
	creating: CreatingCloudWorkspace[],
	organizationId: string | null,
): CloudWorkspaceRow[] | undefined {
	const unlisted = creating
		.filter(
			({ input }) =>
				input.organizationId === organizationId &&
				!listed?.some(({ id }) => id === input.id),
		)
		.map(creatingRow);
	return unlisted.length === 0 ? listed : [...unlisted, ...(listed ?? [])];
}

function creatingRow({
	input,
	submittedAt,
}: CreatingCloudWorkspace): CloudWorkspaceRow {
	const createdAt = new Date(submittedAt);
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
