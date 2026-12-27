import { useDroppable } from "@dnd-kit/core";
import type { SidebarProjectGroup } from "renderer/routes/_authenticated/providers/CollectionsProvider/dashboardSidebarLocal/schema";
import {
	projectGroupDropId,
	useDashboardSidebarDnd,
} from "../../hooks/useSidebarDnd";
import { useDashboardSidebarProjectGroups } from "../../providers/DashboardSidebarProjectGroupsProvider";
import { ProjectGroupHeaderView } from "./components/ProjectGroupHeaderView";

interface DashboardSidebarProjectGroupHeaderProps {
	group: SidebarProjectGroup;
}

/** Header of a user-made section of projects: collapse, rename, remove. */
export function DashboardSidebarProjectGroupHeader({
	group,
}: DashboardSidebarProjectGroupHeaderProps) {
	const {
		canCreateGroup,
		requestCreateGroup,
		requestRenameGroup,
		removeGroup,
		toggleGroupCollapsed,
	} = useDashboardSidebarProjectGroups();
	const { activeType } = useDashboardSidebarDnd();
	const { setNodeRef, isOver } = useDroppable({
		id: projectGroupDropId(group.id),
		disabled: activeType !== "project",
	});

	return (
		<ProjectGroupHeaderView
			headerRef={setNodeRef}
			groupName={group.name}
			isCollapsed={group.isCollapsed}
			isDropTarget={isOver}
			canCreateGroup={canCreateGroup}
			onToggleCollapse={() => toggleGroupCollapsed(group.id)}
			onRename={() => requestRenameGroup(group.id)}
			onCreateGroup={() => requestCreateGroup()}
			onRemove={() => removeGroup(group.id)}
		/>
	);
}
