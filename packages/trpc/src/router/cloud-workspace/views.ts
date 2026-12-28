import type { SelectCloudWorkspace } from "@superset/db/schema";

export function toCloudWorkspaceListItem(row: SelectCloudWorkspace) {
	return {
		id: row.id,
		organizationId: row.organizationId,
		name: row.name,
		branch: row.branch,
		baseBranch: row.baseBranch,
		/** @deprecated Internal; the SDK's `CloudWorkspace` type declares it. */
		provider: row.provider,
		/** @deprecated Internal; the SDK's `CloudWorkspace` type declares it. */
		providerSandboxId: row.providerSandboxId,
		sandboxUrl: row.sandboxUrl,
		status: row.status,
		visibility: row.visibility,
		environmentId: row.environmentId,
		hostVersion: row.hostVersion,
		/** @deprecated Internal; only the CLI's `--json` output carries it. */
		bootAgentCredentialDigest: row.bootAgentCredentialDigest,
		agentStatus: row.agentStatus,
		agentStatusAt: row.agentStatusAt,
		prompt: row.prompt,
		description: row.description,
		projectId: row.projectId,
		deletedAt: row.deletedAt,
		/** @deprecated Internal; desktop 1.39.0-2.0.16 reads it. */
		usageStopAt: row.usageStopAt,
		/** @deprecated Internal; only the CLI's `--json` output carries it. */
		sandboxExpiresAt: row.sandboxExpiresAt,
		/** @deprecated Internal; only the CLI's `--json` output carries it. */
		sandboxSessionId: row.sandboxSessionId,
		machineSize: row.machineSize,
		createdByUserId: row.createdByUserId,
		failureReason: row.failureReason,
		failedAt: row.failedAt,
		/** @deprecated Internal; only the CLI's `--json` output carries it. */
		workspaceDrive: row.workspaceDrive,
		/** @deprecated Internal; only the CLI's `--json` output carries it. */
		version: row.version,
		createdAt: row.createdAt,
		updatedAt: row.updatedAt,
	};
}
