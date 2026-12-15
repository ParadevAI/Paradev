import { i18n } from "@superset/i18n";
import { ArchivedRetentionNote } from "renderer/routes/_authenticated/_dashboard/workspaces/components/ArchivedRetentionNote";
import { BoardColumnIcon } from "renderer/routes/_authenticated/_dashboard/workspaces/components/BoardColumnIcon";
import { DeleteArchivedWorkspacesButton } from "renderer/routes/_authenticated/_dashboard/workspaces/components/DeleteArchivedWorkspacesButton";
import type { AccessibleV2Workspace } from "renderer/routes/_authenticated/_dashboard/workspaces/hooks/useAccessibleWorkspaces";
import {
	BOARD_COLUMN_LABELS,
	type BoardColumnKey,
} from "renderer/routes/_authenticated/_dashboard/workspaces/utils/deriveBoardColumn";
import { WorkspacesBoardCard } from "../WorkspacesBoardCard";

interface WorkspacesBoardColumnProps {
	column: BoardColumnKey;
	workspaces: AccessibleV2Workspace[];
}

export function WorkspacesBoardColumn({
	column,
	workspaces,
}: WorkspacesBoardColumnProps) {
	return (
		// Linear-style lane: a surface one step above the page so the cards
		// read as items sitting in a column rather than floating on the canvas.
		<div className="flex w-[280px] min-w-[280px] shrink-0 flex-col rounded-lg bg-muted/30">
			<div className="flex items-center gap-2 px-3 pt-2.5 pb-2">
				<BoardColumnIcon column={column} />
				<span className="truncate text-[13px] font-medium">
					{i18n._(BOARD_COLUMN_LABELS[column])}
				</span>
				<span className="text-xs tabular-nums text-muted-foreground">
					{workspaces.length}
				</span>
				{column === "archived" ? (
					<DeleteArchivedWorkspacesButton
						workspaces={workspaces}
						className="ml-auto"
					/>
				) : null}
			</div>
			{column === "archived" ? (
				<ArchivedRetentionNote
					workspaces={workspaces}
					className="block px-3 pb-2"
				/>
			) : null}

			<div className="flex min-h-[60px] flex-1 flex-col gap-2 overflow-y-auto px-2 pb-2">
				{workspaces.map((workspace) => (
					<WorkspacesBoardCard key={workspace.id} workspace={workspace} />
				))}
			</div>
		</div>
	);
}
