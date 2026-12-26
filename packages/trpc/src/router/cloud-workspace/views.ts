import type { SelectCloudWorkspace } from "@superset/db/schema";

export function toCloudWorkspaceListItem(row: SelectCloudWorkspace) {
	return {
		id: row.id,
		organizationId: row.organizationId,
		name: row.name,
		branch: row.branch,
		baseBranch: row.baseBranch,
		/** @deprecated */
		provider: row.provider,
		/** @deprecated */
		providerSandboxId: row.providerSandboxId,
		sandboxUrl: row.sandboxUrl,
		status: row.status,
		visibility: row.visibility,
		environmentId: row.environmentId,
		hostVersion: row.hostVersion,
		/** @deprecated */
		bootAgentCredentialDigest: row.bootAgentCredentialDigest,
		agentStatus: row.agentStatus,
		agentStatusAt: row.agentStatusAt,
		prompt: row.prompt,
		description: row.description,
		projectId: row.projectId,
		deletedAt: row.deletedAt,
		/** @deprecated */
		usageStopAt: row.usageStopAt,
		/** @deprecated */
		sandboxExpiresAt: row.sandboxExpiresAt,
		/** @deprecated */
		sandboxSessionId: row.sandboxSessionId,
		machineSize: row.machineSize,
		createdByUserId: row.createdByUserId,
		failureReason: row.failureReason,
		failedAt: row.failedAt,
		/** @deprecated */
		workspaceDrive: row.workspaceDrive,
		/** @deprecated */
		version: row.version,
		createdAt: row.createdAt,
		updatedAt: row.updatedAt,
	};
}
