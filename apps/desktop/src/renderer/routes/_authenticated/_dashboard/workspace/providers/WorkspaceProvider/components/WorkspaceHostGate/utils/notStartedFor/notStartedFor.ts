import { isFilesGoneCloudWorkspace } from "@superset/shared/cloud-workspace-status";
import type { CloudWorkspaceRow } from "renderer/hooks/useCloudWorkspaces";

export function notStartedFor<T extends { workspaceId: string }>(
	hostId: string,
	notStarted: T | null | undefined,
	row: Pick<CloudWorkspaceRow, "status" | "failureReason"> | undefined,
): T | null {
	if (notStarted?.workspaceId !== hostId) return null;
	return row && isFilesGoneCloudWorkspace(row) ? null : notStarted;
}
