import type { CloudWorkspaceRow } from "renderer/hooks/useCloudWorkspaces";

export function filesGone(
	row: Pick<CloudWorkspaceRow, "status" | "failureReason">,
): boolean {
	return (
		row.status === "failed" &&
		(row.failureReason === "snapshot_expired" ||
			row.failureReason === "sandbox_gone")
	);
}

export function notStartedFor<T extends { workspaceId: string }>(
	hostId: string,
	notStarted: T | null | undefined,
	row: Pick<CloudWorkspaceRow, "status" | "failureReason"> | undefined,
): T | null {
	if (notStarted?.workspaceId !== hostId) return null;
	return row && filesGone(row) ? null : notStarted;
}
