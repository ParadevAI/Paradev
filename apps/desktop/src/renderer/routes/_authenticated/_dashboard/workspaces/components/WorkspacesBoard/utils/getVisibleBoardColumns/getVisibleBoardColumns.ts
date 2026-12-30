import {
	type BoardColumnKey,
	LIVE_BOARD_COLUMNS,
} from "renderer/routes/_authenticated/_dashboard/workspaces/utils/deriveBoardColumn";

/** Merged is the one column that only appears once a workspace is in it. */
export function getVisibleBoardColumns(
	workspaceCount: (column: BoardColumnKey) => number,
	statusFilters: readonly BoardColumnKey[] = [],
): BoardColumnKey[] {
	return LIVE_BOARD_COLUMNS.filter(
		(column) =>
			(statusFilters.length === 0 || statusFilters.includes(column)) &&
			(column !== "merged" || workspaceCount(column) > 0),
	);
}
