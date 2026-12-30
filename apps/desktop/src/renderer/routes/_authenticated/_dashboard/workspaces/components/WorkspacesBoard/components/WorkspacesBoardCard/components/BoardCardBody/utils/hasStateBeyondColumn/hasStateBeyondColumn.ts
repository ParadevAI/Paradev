import type { AccessibleV2Workspace } from "renderer/routes/_authenticated/_dashboard/workspaces/hooks/useAccessibleWorkspaces";

/**
 * True for the states a board column holds but does not name: a sandbox
 * that is being created or that failed, and an agent that failed.
 */
export function hasStateBeyondColumn(
	workspace: Pick<AccessibleV2Workspace, "agentStatus" | "sandbox">,
): boolean {
	const sandboxStatus = workspace.sandbox?.status;
	return (
		sandboxStatus === "failed" ||
		sandboxStatus === "provisioning" ||
		workspace.agentStatus === "failed"
	);
}
