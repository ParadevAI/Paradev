import {
	SortableContext,
	verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { useLingui } from "@lingui/react/macro";
import {
	customLaneContainer,
	dropZoneId,
	parseId,
	useDashboardSidebarDnd,
} from "../../hooks/useSidebarDnd";
import type { DashboardSidebarCustomLane as CustomLane } from "../../types";
import { DashboardSidebarLaneBody } from "../DashboardSidebarLaneBody";
import { DashboardSidebarWorkspaceItem } from "../DashboardSidebarWorkspaceItem";
import { SidebarDropZone } from "../SidebarDropZone";
import { SortableProjectWrapper } from "../SortableProjectWrapper";
import { SortableWorkspaceItem } from "../SortableWorkspaceItem";
import { CustomLaneHeader } from "./components/CustomLaneHeader";

const NO_ROWS: never[] = [];

interface DashboardSidebarCustomLaneProps {
	lane: CustomLane;
	isSidebarCollapsed: boolean;
	isProjectDragDisabled: boolean;
	workspaceShortcutLabels: Map<string, string>;
	onWorkspaceHover: (workspaceId: string) => void | Promise<void>;
	onToggleProjectCollapse: (projectId: string) => void;
}

/**
 * A user-made lane: projects, workspaces and sessions in one ordered list.
 * A project keeps its own workspaces nested under it. The collapsed rail has
 * no lane chrome, so it shows the rows only.
 */
export function DashboardSidebarCustomLane({
	lane,
	isSidebarCollapsed,
	isProjectDragDisabled,
	workspaceShortcutLabels,
	onWorkspaceHover,
	onToggleProjectCollapse,
}: DashboardSidebarCustomLaneProps) {
	const { t } = useLingui();
	const { laneItems, projectsById, workspacesById } = useDashboardSidebarDnd();
	const rowIds = laneItems[lane.id] ?? NO_ROWS;

	const rows = (
		<SortableContext items={rowIds} strategy={verticalListSortingStrategy}>
			{rowIds.map((id) => {
				const workspaceId = parseId(id)?.realId;
				if (workspaceId === undefined) {
					const project = projectsById.get(String(id));
					return project ? (
						<SortableProjectWrapper
							key={project.id}
							project={project}
							isCollapsed={isSidebarCollapsed}
							isDragDisabled={isProjectDragDisabled}
							workspaceShortcutLabels={workspaceShortcutLabels}
							onWorkspaceHover={onWorkspaceHover}
							onToggleCollapse={onToggleProjectCollapse}
						/>
					) : null;
				}
				const workspace = workspacesById.get(workspaceId);
				if (!workspace) return null;
				if (isSidebarCollapsed) {
					return (
						<DashboardSidebarWorkspaceItem
							key={workspace.id}
							workspace={workspace}
							isCollapsed
							onHoverCardOpen={onWorkspaceHover}
						/>
					);
				}
				const project = workspace.projectId
					? projectsById.get(workspace.projectId)
					: null;
				return (
					<SortableWorkspaceItem
						key={workspace.id}
						sortableId={String(id)}
						workspace={workspace}
						indentation="top-level"
						pinnedContext={{
							projectName: project?.name ?? null,
							projectIconUrl: project?.iconUrl ?? null,
						}}
						onHoverCardOpen={onWorkspaceHover}
						shortcutLabel={workspaceShortcutLabels.get(workspace.id)}
					/>
				);
			})}
		</SortableContext>
	);

	if (isSidebarCollapsed) {
		return <div className="flex flex-col gap-0.5">{rows}</div>;
	}

	return (
		<>
			<CustomLaneHeader lane={lane} />
			<DashboardSidebarLaneBody isCollapsed={lane.isCollapsed}>
				{rows}
				{rowIds.length === 0 && (
					<SidebarDropZone
						dropZoneId={dropZoneId(customLaneContainer(lane.id))}
						label={t({
							message: "Drop projects, workspaces, or sessions here",
						})}
					/>
				)}
			</DashboardSidebarLaneBody>
		</>
	);
}
