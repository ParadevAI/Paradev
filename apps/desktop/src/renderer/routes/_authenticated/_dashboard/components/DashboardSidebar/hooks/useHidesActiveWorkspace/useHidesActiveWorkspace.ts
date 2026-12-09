import { useRouterState } from "@tanstack/react-router";
import { isWorkspaceRouteActive } from "../../utils/isWorkspaceRouteActive";

export function useHidesActiveWorkspace(
	isCollapsed: boolean,
	workspaces: readonly { id: string }[],
): boolean {
	return useRouterState({
		select: (state) =>
			isCollapsed &&
			workspaces.some((workspace) =>
				isWorkspaceRouteActive(state, workspace.id),
			),
	});
}
