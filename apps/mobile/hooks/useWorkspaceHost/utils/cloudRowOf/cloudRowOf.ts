import type { CloudWorkspaceRow } from "@/hooks/useCloudWorkspaces";

/** The listed row, else the row of a create still on its way to the list; never a failed create's. */
export function cloudRowOf(
	listed: readonly CloudWorkspaceRow[],
	workspaceId: string | null,
	pending:
		| { row: CloudWorkspaceRow | null; failure: unknown | null }
		| undefined,
): CloudWorkspaceRow | null {
	const row = listed.find((candidate) => candidate.id === workspaceId);
	if (row) return row;
	return pending && !pending.failure ? pending.row : null;
}
