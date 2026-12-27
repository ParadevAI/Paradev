import { NavigationRouteContext } from "expo-router/react-navigation";
import { type ReactNode, useContext, useMemo } from "react";
import {
	type SeeThroughOptions,
	VisibleRoutesContext,
	visibleRouteKeys,
} from "../../visibleRoutes";

interface VisibleScreensProps {
	state: { index: number; routes: readonly { key: string }[] };
	descriptors: Record<string, { options: SeeThroughOptions } | undefined>;
	children: ReactNode;
}

/**
 * A stack's `layout`: tells each screen whether it is on screen, which focus
 * does not say for a screen under a half-height sheet or a transparent modal.
 */
export function VisibleScreens({
	state,
	descriptors,
	children,
}: VisibleScreensProps) {
	const parentVisible = useContext(VisibleRoutesContext);
	const parentRoute = useContext(NavigationRouteContext);
	const shown =
		!parentVisible || !parentRoute || parentVisible.has(parentRoute.key);
	const signature = shown
		? visibleRouteKeys(state, (key) => descriptors[key]?.options).join("\n")
		: "";
	const visible = useMemo(
		() => new Set(signature ? signature.split("\n") : []),
		[signature],
	);
	return (
		<VisibleRoutesContext.Provider value={visible}>
			{children}
		</VisibleRoutesContext.Provider>
	);
}
