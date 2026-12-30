import { slugifyForBranch } from "@superset/shared/workspace-launch";
import type { AccessibleV2Workspace } from "renderer/routes/_authenticated/_dashboard/workspaces/hooks/useAccessibleWorkspaces";

/** True when the words of the branch's last segment are the leading words of the name. */
export function branchRepeatsName(
	workspace: Pick<AccessibleV2Workspace, "name" | "branch">,
): boolean {
	const segment = workspace.branch.split("/").at(-1)?.toLowerCase();
	if (!segment || !workspace.name) return false;
	const nameSlug = slugifyForBranch(workspace.name);
	return nameSlug === segment || nameSlug.startsWith(`${segment}-`);
}
