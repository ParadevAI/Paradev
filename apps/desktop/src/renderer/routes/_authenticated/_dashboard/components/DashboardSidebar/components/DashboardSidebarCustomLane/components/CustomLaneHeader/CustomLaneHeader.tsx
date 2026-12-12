import { useDroppable } from "@dnd-kit/core";
import {
	customLaneHeaderDropId,
	useDashboardSidebarDnd,
} from "../../../../hooks/useSidebarDnd";
import { useDashboardSidebarCustomLanes } from "../../../../providers/DashboardSidebarCustomLanesProvider";
import type { DashboardSidebarCustomLane } from "../../../../types";
import { CustomLaneAttentionStatus } from "./components/CustomLaneAttentionStatus";
import { CustomLaneHeaderView } from "./components/CustomLaneHeaderView";

interface CustomLaneHeaderProps {
	lane: DashboardSidebarCustomLane;
}

export function CustomLaneHeader({ lane }: CustomLaneHeaderProps) {
	const {
		canCreateLane,
		requestCreateLane,
		requestRenameLane,
		removeLane,
		toggleLaneCollapsed,
	} = useDashboardSidebarCustomLanes();
	const { activeType } = useDashboardSidebarDnd();
	const { setNodeRef, isOver } = useDroppable({
		id: customLaneHeaderDropId(lane.id),
		disabled: activeType !== "project" && activeType !== "workspace",
	});

	return (
		<CustomLaneHeaderView
			headerRef={setNodeRef}
			laneName={lane.name}
			isCollapsed={lane.isCollapsed}
			isDropTarget={isOver}
			statusIndicator={
				lane.isCollapsed ? (
					<CustomLaneAttentionStatus items={lane.items} />
				) : undefined
			}
			canCreateLane={canCreateLane}
			onToggleCollapse={() => toggleLaneCollapsed(lane.id)}
			onRename={() => requestRenameLane(lane.id)}
			onCreateLane={() => requestCreateLane()}
			onRemove={() => removeLane(lane.id)}
		/>
	);
}
