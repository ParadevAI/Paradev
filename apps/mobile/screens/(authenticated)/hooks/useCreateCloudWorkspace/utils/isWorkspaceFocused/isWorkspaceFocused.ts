interface FocusState {
	index?: number;
	routes: ReadonlyArray<{ name: string; params?: object; state?: FocusState }>;
}

/**
 * Whether the screen in front belongs to this workspace. Read from the
 * navigation state, because the screen that started a create can be gone by
 * the time it fails, and its `usePathname` with it.
 */
export function isWorkspaceFocused(
	state: FocusState | undefined,
	workspaceId: string,
): boolean {
	const route = state?.routes[state.index ?? state.routes.length - 1];
	if (!route) return false;
	if (
		route.name.startsWith("workspace/[id]") &&
		(route.params as { id?: unknown } | undefined)?.id === workspaceId
	) {
		return true;
	}
	return isWorkspaceFocused(route.state, workspaceId);
}
