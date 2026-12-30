interface StackRoute {
	key: string;
	name: string;
}

/**
 * The routes named `screenName` that the drawer can slide aside. A sheet or
 * modal, and every screen above it, is drawn over the drawer.
 */
export function drawerRouteKeys(
	routes: readonly StackRoute[],
	presentationOf: (key: string) => string | undefined,
	screenName: string,
): string[] {
	const keys: string[] = [];
	for (const route of routes) {
		const presentation = presentationOf(route.key);
		if (presentation !== undefined && presentation !== "card") break;
		if (route.name === screenName) keys.push(route.key);
	}
	return keys;
}
