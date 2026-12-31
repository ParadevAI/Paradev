import type { CloudWorkspaceRow } from "@/hooks/useCloudWorkspaces";

type List = "active" | "archived";

const pending = new Map<string, { to: List; row: CloudWorkspaceRow }>();

export function beginCloudMove(to: List, row: CloudWorkspaceRow): void {
	pending.set(row.id, { to, row });
}

export function endCloudMove(id: string): void {
	pending.delete(id);
}

/**
 * A list fetched while an archive, unarchive or retry is in flight still has
 * the row as it was; show it as the user just left it until the request settles.
 */
export function withPendingCloudMoves(
	list: List,
	rows: CloudWorkspaceRow[],
): CloudWorkspaceRow[] {
	if (pending.size === 0) return rows;
	const kept = rows.flatMap((row) => {
		const move = pending.get(row.id);
		if (!move) return [row];
		return move.to === list ? [move.row] : [];
	});
	for (const [id, move] of pending) {
		if (move.to === list && !kept.some((row) => row.id === id)) {
			kept.unshift(move.row);
		}
	}
	return kept;
}
