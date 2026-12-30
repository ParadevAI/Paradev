import type { CloudWorkspaceRow } from "@/hooks/useCloudWorkspaces";

/** The user went back to Home from their own cloud workspace while its agent still works. */
export function leftWorkingAgent({
	from,
	to,
	rows,
	userId,
}: {
	from: string;
	to: string;
	rows: Pick<CloudWorkspaceRow, "id" | "createdByUserId" | "agentStatus">[];
	userId: string;
}): boolean {
	const left = from.match(/^\/workspace\/([^/]+)/)?.[1];
	if (!left || to !== "/") return false;
	return rows.some(
		(row) =>
			row.id === left &&
			row.createdByUserId === userId &&
			row.agentStatus === "working",
	);
}
