import {
	type CloudWorkspaceStatus,
	isArchivedCloudWorkspaceStatus,
	isFilesGoneCloudWorkspace,
	isLiveCloudWorkspaceStatus,
} from "@superset/shared/cloud-workspace-status";

export function cloudWaitView({
	status,
	failureReason = null,
	unreachable,
	stuck,
}: {
	status: CloudWorkspaceStatus;
	failureReason?: string | null;
	unreachable: boolean;
	stuck: boolean;
}): "archived" | "files-gone" | "failed" | "unreachable" | "wait" | "steps" {
	if (isArchivedCloudWorkspaceStatus(status)) return "archived";
	if (isFilesGoneCloudWorkspace({ status, failureReason })) return "files-gone";
	if (status === "failed") return "failed";
	if (!isLiveCloudWorkspaceStatus(status)) return "steps";
	return unreachable && stuck ? "unreachable" : "wait";
}
