import { boolean, string } from "@superset/cli-framework";

export const sessionWorkspaceOptions = {
	workspace: string().required().desc("Workspace ID"),
	host: string().desc(
		"Host the workspace lives on, or `cloud` (default: the cloud if your account has cloud workspaces, else this machine)",
	),
	local: boolean().desc("The workspace is on this machine"),
};
