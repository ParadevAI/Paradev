const USER_ARCHIVE_REASON = "user";

/** `absent`: the host has no such workspace, so another host can have it. */
export type WorkspaceState = "live" | "archived" | "deleted" | "absent";

/** The host's `isTombstoned` rule. An archive by the user can be undone, so it is not a deletion. */
export function workspaceState(row: {
	archivedAt?: number | null;
	archiveReason?: string | null;
}): WorkspaceState {
	if (row.archivedAt == null) return "live";
	return row.archiveReason === USER_ARCHIVE_REASON ? "archived" : "deleted";
}
