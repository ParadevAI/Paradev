import { slugifyForBranch } from "@superset/shared/workspace-launch";
import type { AccessibleV2Workspace } from "renderer/routes/_authenticated/_dashboard/workspaces/hooks/useAccessibleWorkspaces";

/** True when the branch's last segment is the name, or its first two or more words. */
export function branchRepeatsName(
	workspace: Pick<AccessibleV2Workspace, "name" | "branch">,
): boolean {
	const segment = workspace.branch.split("/").at(-1)?.toLowerCase();
	if (!segment || !workspace.name) return false;
	const nameSlug = slugifyForBranch(workspace.name);
	if (nameSlug === segment) return true;
	return segment.includes("-") && nameSlug.startsWith(`${segment}-`);
}
