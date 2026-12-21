import { CLOUD_WORKSPACE_FALLBACK_NAME } from "@superset/shared/cloud-workspace-status";
import type { RouterInputs } from "@superset/trpc";
import type { CloudWorkspaceRow } from "../../useCloudWorkspaces";

export interface CreatingCloudWorkspace {
	input: RouterInputs["cloudWorkspace"]["create"] & { id: string };
	submittedAt: number;
}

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
		sandboxUrl: null,
		status: "provisioning",
		visibility: "org",
		environmentId: input.environmentId,
		hostVersion: null,
		agentStatus: null,
		agentStatusAt: null,
		prompt: input.typedPrompt ?? input.prompt ?? null,
		description: null,
		projectId: null,
		deletedAt: null,
		machineSize: input.machineSize ?? null,
		createdByUserId: null,
		failureReason: null,
		failedAt: null,
		createdAt,
		updatedAt: createdAt,
		createdBy: null,
		presence: [],
		tags: input.tags ?? [],
	};
}
