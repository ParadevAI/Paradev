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
