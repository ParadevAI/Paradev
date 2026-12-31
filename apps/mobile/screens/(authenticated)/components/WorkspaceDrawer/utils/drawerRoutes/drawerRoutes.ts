interface StackRoute {
	key: string;
	name: string;
	params?: object;
}

interface DrawerRoutes {
	/** Keys of the routes that offer the drawer. */
	routeKeys: readonly string[];
	/** The workspace in front, when its route offers the drawer. */
	activeWorkspaceId: string | null;
}

export const NO_DRAWER_ROUTES: DrawerRoutes = {
	routeKeys: [],
	activeWorkspaceId: null,
};

/**
 * The routes named `screenName` that the drawer can slide aside. A sheet or
 * modal, and every screen above it, is drawn over the drawer.
 */
export function drawerRoutes(
	routes: readonly StackRoute[],
	focusedIndex: number,
	presentationOf: (key: string) => string | undefined,
	screenName: string,
): DrawerRoutes {
	const routeKeys: string[] = [];
	for (const route of routes) {
		const presentation = presentationOf(route.key);
		if (presentation !== undefined && presentation !== "card") break;
		if (route.name === screenName) routeKeys.push(route.key);
	}
	const focused = routes[focusedIndex];
	const id = (focused?.params as { id?: unknown } | undefined)?.id;
	return {
		routeKeys,
		activeWorkspaceId:
			focused && routeKeys.includes(focused.key) && typeof id === "string"
				? id
				: null,
	};
}
