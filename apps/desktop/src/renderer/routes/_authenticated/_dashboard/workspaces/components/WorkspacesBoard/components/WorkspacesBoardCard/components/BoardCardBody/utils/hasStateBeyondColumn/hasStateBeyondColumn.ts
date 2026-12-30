import { deriveBoardColumn } from "renderer/routes/_authenticated/_dashboard/workspaces/utils/deriveBoardColumn";

type StateInputs = Parameters<typeof deriveBoardColumn>[0];

export function hasStateBeyondColumn(workspace: StateInputs): boolean {
	const sandboxStatus = workspace.sandbox?.status;
	if (sandboxStatus === "failed" || sandboxStatus === "provisioning") {
		return true;
	}
	switch (workspace.agentStatus) {
		case "failed":
			return true;
		case "permission":
			return deriveBoardColumn(workspace) !== "attention";
		case "working":
			return deriveBoardColumn(workspace) !== "working";
		default:
			return false;
	}
}
