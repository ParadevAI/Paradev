import {
	type CloudWorkspaceStatus,
	isArchivedCloudWorkspaceStatus,
	isLiveCloudWorkspaceStatus,
} from "@superset/shared/cloud-workspace-status";

export function cloudWaitView({
	status,
	unreachable,
	stuck,
}: {
	status: CloudWorkspaceStatus;
	unreachable: boolean;
	stuck: boolean;
}): "archived" | "failed" | "unreachable" | "wait" | "steps" {
	if (isArchivedCloudWorkspaceStatus(status)) return "archived";
	if (status === "failed") return "failed";
	if (!isLiveCloudWorkspaceStatus(status)) return "steps";
	return unreachable && stuck ? "unreachable" : "wait";
}
