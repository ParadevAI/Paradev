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
	resizing = false,
}: {
	status: CloudWorkspaceStatus;
	failureReason?: string | null;
	unreachable: boolean;
	stuck: boolean;
	wakeFailed?: boolean;
	resizing?: boolean;
}): "archived" | "files-gone" | "failed" | "unreachable" | "wait" {
	if (isArchivedCloudWorkspaceStatus(status)) return "archived";
	if (isFilesGoneCloudWorkspace({ status, failureReason })) return "files-gone";
	if (status === "failed") return "failed";
	if (resizing) return "wait";
	return wakeFailed || (unreachable && stuck) ? "unreachable" : "wait";
}
