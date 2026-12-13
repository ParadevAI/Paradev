import { useEffect, useMemo } from "react";
import {
	shouldSelectAllWorkspaces,
	useDashboardSidebarSelection,
} from "../../providers/DashboardSidebarSelectionProvider";
import type {
	DashboardSidebarProject,
	DashboardSidebarProjectChild,
} from "../../types";
import { SESSIONS_CONTAINER } from "../useSidebarDnd";

interface UseSelectAllWorkspacesShortcutInput {
	projects: DashboardSidebarProject[];
	sessionChildren: DashboardSidebarProjectChild[];
}

/** With a selection, Cmd+A selects every workspace of the selection's lane. */
export function useSelectAllWorkspacesShortcut({
	projects,
	sessionChildren,
}: UseSelectAllWorkspacesShortcutInput) {
	const { selectedProjectId, selectedWorkspaceIds, selectWorkspaces } =
		useDashboardSidebarSelection();
	const laneWorkspaceIds = useMemo(() => {
		const children =
			selectedProjectId === SESSIONS_CONTAINER
				? sessionChildren
				: (projects.find((project) => project.id === selectedProjectId)
						?.children ?? []);
		return children.flatMap((child) =>
			child.type === "workspace"
				? [child.workspace.id]
				: child.section.workspaces.map((workspace) => workspace.id),
		);
	}, [projects, sessionChildren, selectedProjectId]);
	const hasSelection = selectedWorkspaceIds.some((id) =>
		laneWorkspaceIds.includes(id),
	);

	useEffect(() => {
		if (!hasSelection || selectedProjectId === null) return;
		const handleKeyDown = (event: KeyboardEvent) => {
			const hasOpenOverlay =
				document.querySelector(
					'[role="dialog"], [role="alertdialog"], [role="menu"]',
				) !== null;
			if (
				!shouldSelectAllWorkspaces({
					key: event.key,
					ctrlKey: event.ctrlKey,
					metaKey: event.metaKey,
					shiftKey: event.shiftKey,
					altKey: event.altKey,
					target: event.target,
					hasOpenOverlay,
				})
			) {
				return;
			}
			event.preventDefault();
			selectWorkspaces(selectedProjectId, laneWorkspaceIds);
		};
		window.addEventListener("keydown", handleKeyDown);
		return () => window.removeEventListener("keydown", handleKeyDown);
	}, [hasSelection, selectedProjectId, selectWorkspaces, laneWorkspaceIds]);
}
