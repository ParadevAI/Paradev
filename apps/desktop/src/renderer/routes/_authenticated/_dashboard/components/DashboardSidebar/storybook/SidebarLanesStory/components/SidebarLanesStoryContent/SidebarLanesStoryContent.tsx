import type { ComponentProps } from "react";
import { useSidebarSectionsCollapseStore } from "renderer/stores/sidebar-sections-collapse";
import { DashboardSidebarLanesView } from "../../../../components/DashboardSidebarLanesView";
import { useDashboardSidebarProjectGroups } from "../../../../providers/DashboardSidebarProjectGroupsProvider";

type SidebarLanesStoryContentProps = Omit<
	ComponentProps<typeof DashboardSidebarLanesView>,
	"projectGroups" | "workspacesListCollapsed"
>;

/** Reads the two values the real container reads from the same sources. */
export function SidebarLanesStoryContent(props: SidebarLanesStoryContentProps) {
	const { groups } = useDashboardSidebarProjectGroups();
	const workspacesListCollapsed = useSidebarSectionsCollapseStore(
		(state) => state.collapsed.workspaces,
	);
	return (
		<DashboardSidebarLanesView
			{...props}
			projectGroups={groups}
			workspacesListCollapsed={workspacesListCollapsed}
		/>
	);
}
