import { deriveBoardColumn } from "renderer/routes/_authenticated/_dashboard/workspaces/utils/deriveBoardColumn";

type LiveStateInputs = Parameters<typeof deriveBoardColumn>[0];

/** True while something is happening or waiting; the list row then shows
 * the status glyph before the name. */
export function hasLiveWorkspaceState(workspace: LiveStateInputs): boolean {
	if (workspace.archivedAt != null) return false;
	return (
		workspace.sandbox?.status === "provisioning" ||
		workspace.sandbox?.status === "failed" ||
		workspace.agentStatus === "working" ||
		workspace.agentStatus === "permission" ||
		workspace.agentStatus === "failed" ||
		deriveBoardColumn(workspace) === "finished"
	);
}
