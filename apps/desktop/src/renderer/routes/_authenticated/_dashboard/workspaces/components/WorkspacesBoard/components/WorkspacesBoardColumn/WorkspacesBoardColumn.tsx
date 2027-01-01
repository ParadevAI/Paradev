import { i18n } from "@superset/i18n";
import { cn } from "@superset/ui/utils";
import { useId } from "react";
import { BoardColumnIcon } from "renderer/routes/_authenticated/_dashboard/workspaces/components/BoardColumnIcon";
import type { AccessibleV2Workspace } from "renderer/routes/_authenticated/_dashboard/workspaces/hooks/useAccessibleWorkspaces";
import {
	BOARD_COLUMN_LABELS,
	type BoardColumnKey,
} from "renderer/routes/_authenticated/_dashboard/workspaces/utils/deriveBoardColumn";
import { WorkspacesBoardCard } from "../WorkspacesBoardCard";

interface WorkspacesBoardColumnProps {
	column: BoardColumnKey;
	workspaces: AccessibleV2Workspace[];
	showProject: boolean;
}

export function WorkspacesBoardColumn({
	column,
	workspaces,
	showProject,
}: WorkspacesBoardColumnProps) {
	const label = i18n._(BOARD_COLUMN_LABELS[column]);
	const isEmpty = workspaces.length === 0;
	const labelId = useId();
	return (
		// Linear-style lane: a surface one step above the page so the cards
		// read as items sitting in a column rather than floating on the canvas.
		<div
			className={cn(
				"@container flex w-[280px] flex-col rounded-lg",
				isEmpty ? "min-w-11 shrink" : "min-w-[280px] shrink-0 bg-muted/30",
			)}
		>
			<div
				title={label}
				className="relative flex items-center gap-2 px-3 pt-2.5 pb-2 @max-[8rem]:justify-center @max-[8rem]:px-0"
			>
				<BoardColumnIcon column={column} />
				<h3
					id={labelId}
					className="truncate text-[13px] font-medium @max-[8rem]:sr-only"
				>
					{label}
				</h3>
				<span className="text-xs tabular-nums text-muted-foreground">
					{workspaces.length}
				</span>
			</div>

			<ul
				aria-labelledby={labelId}
				className="flex min-h-[60px] flex-1 flex-col gap-2 overflow-y-auto px-2 pb-2"
			>
				{workspaces.map((workspace) => (
					<li key={workspace.id}>
						<WorkspacesBoardCard
							workspace={workspace}
							showProject={showProject}
						/>
					</li>
				))}
			</ul>
		</div>
	);
}
