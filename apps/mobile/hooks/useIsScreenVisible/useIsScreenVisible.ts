import { useIsFocused } from "expo-router";
import { NavigationRouteContext } from "expo-router/react-navigation";
import { useContext } from "react";
import { VisibleRoutesContext } from "@/lib/navigation/visibleRoutes";

/** Focused, or still on screen under a half-height sheet or a transparent modal. */
export function useIsScreenVisible(): boolean {
	const focused = useIsFocused();
	const visible = useContext(VisibleRoutesContext);
	const route = useContext(NavigationRouteContext);
	return focused || (!!visible && !!route && visible.has(route.key));
}
