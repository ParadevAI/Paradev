import {
	type CloudWorkspaceStatus,
	isArchivedCloudWorkspaceStatus,
	isFilesGoneCloudWorkspace,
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
}): "archived" | "files-gone" | "failed" | "unreachable" | "wait" {
	if (isArchivedCloudWorkspaceStatus(status)) return "archived";
	if (isFilesGoneCloudWorkspace({ status, failureReason })) return "files-gone";
	if (status === "failed") return "failed";
	return unreachable && stuck ? "unreachable" : "wait";
}
