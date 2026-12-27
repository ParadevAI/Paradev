import type { StoredCloudWorkspaceStatus } from "@superset/db/schema";

/** Provisioned, and not failed or archived: awake or asleep, it can be used and opened. */
export function isLiveStatus(status: StoredCloudWorkspaceStatus): boolean {
	return status === "awake" || status === "asleep";
}
