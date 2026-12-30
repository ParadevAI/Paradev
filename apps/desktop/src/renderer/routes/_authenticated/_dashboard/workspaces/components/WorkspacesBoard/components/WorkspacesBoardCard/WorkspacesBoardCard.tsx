import { memo } from "react";
import { WorkspaceContextMenu } from "renderer/routes/_authenticated/_dashboard/workspaces/components/WorkspaceContextMenu";
import type { AccessibleV2Workspace } from "renderer/routes/_authenticated/_dashboard/workspaces/hooks/useAccessibleWorkspaces";
import { BoardCardBody } from "./components/BoardCardBody";

interface WorkspacesBoardCardProps {
	workspace: AccessibleV2Workspace;
	showProject: boolean;
}

// Memoized for the same reason as WorkspaceRow: board-wide filter changes
// must not re-render every card.
export const WorkspacesBoardCard = memo(function WorkspacesBoardCard({
	workspace,
	showProject,
}: WorkspacesBoardCardProps) {
	return (
		<WorkspaceContextMenu workspace={workspace}>
			{(actions) => (
				<BoardCardBody
					workspace={workspace}
					showProject={showProject}
					onOpen={actions.open}
				/>
			)}
		</WorkspaceContextMenu>
	);
});
