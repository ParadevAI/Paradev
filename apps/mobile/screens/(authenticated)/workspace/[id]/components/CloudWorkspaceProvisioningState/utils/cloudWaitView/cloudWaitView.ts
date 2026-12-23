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
	wakeFailed = false,
}: {
	status: CloudWorkspaceStatus;
	failureReason?: string | null;
	unreachable: boolean;
	stuck: boolean;
	wakeFailed?: boolean;
}): "archived" | "files-gone" | "failed" | "unreachable" | "wait" {
	if (isArchivedCloudWorkspaceStatus(status)) return "archived";
	if (isFilesGoneCloudWorkspace({ status, failureReason })) return "files-gone";
	if (status === "failed") return "failed";
	return wakeFailed || (unreachable && stuck) ? "unreachable" : "wait";
}
