import { DashboardSidebarBulkActions } from "../../components/DashboardSidebarBulkActions";
import { DashboardSidebarProjectSection } from "../../components/DashboardSidebarProjectSection";
import { DashboardSidebarSectionHeader } from "../../components/DashboardSidebarSectionHeader";
import type { DashboardSidebarProject } from "../../types";
import { SidebarStoryFrame } from "../SidebarStoryFrame";

interface BulkActionsStoryProps {
	project: DashboardSidebarProject;
}

/** The toolbar with the rows that select into it; it has no props for the selection. */
export function BulkActionsStory({ project }: BulkActionsStoryProps) {
	return (
		<div className="w-72 bg-background py-2" data-workspace-selection-surface>
			<SidebarStoryFrame projects={[project]}>
				<DashboardSidebarBulkActions projects={[project]} sessionChildren={[]}>
					<DashboardSidebarSectionHeader
						label="Projects"
						isCollapsed={false}
						onToggle={() => {}}
					/>
				</DashboardSidebarBulkActions>
				<DashboardSidebarProjectSection
					project={project}
					workspaceShortcutLabels={new Map()}
					onWorkspaceHover={() => {}}
					onToggleCollapse={() => {}}
				/>
			</SidebarStoryFrame>
		</div>
	);
}
