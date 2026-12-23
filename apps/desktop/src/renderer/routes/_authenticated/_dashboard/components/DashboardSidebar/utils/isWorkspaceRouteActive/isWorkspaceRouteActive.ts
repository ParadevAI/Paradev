import type { RouterState } from "@tanstack/react-router";

type DisplayedRouteState = Pick<
	RouterState,
	"isLoading" | "location" | "resolvedLocation"
>;

export function isWorkspaceRouteActive(
	state: DisplayedRouteState,
	workspaceId: string,
): boolean {
	const path = `/workspace/${workspaceId}`;
	// While a navigation loads, the page on screen is still the
	// resolved one; match it, as useMatchRoute does.
	const { pathname } = state.isLoading
		? (state.resolvedLocation ?? state.location)
		: state.location;
	return pathname === path || pathname.startsWith(`${path}/`);
}
