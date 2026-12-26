import type { AccessibleV2Workspace } from "../../hooks/useAccessibleWorkspaces";

export function shouldShowWorkspaceBranch(
	workspace: Pick<AccessibleV2Workspace, "name" | "branch" | "type">,
) {
	return (
		workspace.type !== "session" &&
		!!workspace.name &&
		!!workspace.branch &&
		workspace.branch.toLowerCase() !== workspace.name.toLowerCase()
	);
}
