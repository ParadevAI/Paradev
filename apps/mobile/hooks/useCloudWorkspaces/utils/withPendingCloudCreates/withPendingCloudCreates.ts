import type { CloudWorkspaceRow } from "../../useCloudWorkspaces";

/** A list fetched before create has written its row still shows the workspace the user is already in. */
export function withPendingCloudCreates(
	rows: CloudWorkspaceRow[],
	pending: readonly CloudWorkspaceRow[],
): CloudWorkspaceRow[] {
	const unlisted = pending.filter(
		(row) => !rows.some((listed) => listed.id === row.id),
	);
	return unlisted.length === 0 ? rows : [...unlisted, ...rows];
}
