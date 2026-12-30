import { useMemo } from "react";
import type { AccessibleV2Workspace } from "renderer/routes/_authenticated/_dashboard/workspaces/hooks/useAccessibleWorkspaces";
import { useWorkspacesFilterStore } from "renderer/routes/_authenticated/_dashboard/workspaces/stores/workspacesFilterStore";
import {
	BOARD_COLUMN_ORDER,
	type BoardColumnKey,
	deriveBoardColumn,
} from "renderer/routes/_authenticated/_dashboard/workspaces/utils/deriveBoardColumn";
import { compareWorkspacesBy } from "renderer/routes/_authenticated/_dashboard/workspaces/utils/sortWorkspaces";
import { WorkspacesEmptyState } from "../WorkspacesEmptyState";
import { WorkspacesBoardColumn } from "./components/WorkspacesBoardColumn";
import { getVisibleBoardColumns } from "./utils/getVisibleBoardColumns";

interface WorkspacesBoardProps {
	workspaces: AccessibleV2Workspace[];
	isReady: boolean;
}

export function WorkspacesBoard({ workspaces, isReady }: WorkspacesBoardProps) {
	const orderBy = useWorkspacesFilterStore((state) => state.orderBy);
	const statusFilters = useWorkspacesFilterStore(
		(state) => state.statusFilters,
	);

	const byColumn = useMemo(() => {
		const map = new Map<BoardColumnKey, AccessibleV2Workspace[]>(
			BOARD_COLUMN_ORDER.map((column) => [column, []]),
		);
		for (const workspace of workspaces) {
			if (workspace.archivedAt != null) continue;
			map.get(deriveBoardColumn(workspace))?.push(workspace);
		}
		const compare = compareWorkspacesBy(orderBy);
		for (const column of map.values()) {
			column.sort(compare);
		}
		return map;
	}, [workspaces, orderBy]);

	if (workspaces.length === 0) return isReady ? <WorkspacesEmptyState /> : null;

	const visibleColumns = getVisibleBoardColumns(
		(column) => byColumn.get(column)?.length ?? 0,
		statusFilters,
	);

	return (
		<div className="flex-1 overflow-x-auto overflow-y-hidden">
			<div className="flex h-full gap-3 py-4 pl-6 after:w-3 after:shrink-0 after:content-['']">
				{visibleColumns.map((column) => (
					<WorkspacesBoardColumn
						key={column}
						column={column}
						workspaces={byColumn.get(column) ?? []}
					/>
				))}
			</div>
		</div>
	);
}
