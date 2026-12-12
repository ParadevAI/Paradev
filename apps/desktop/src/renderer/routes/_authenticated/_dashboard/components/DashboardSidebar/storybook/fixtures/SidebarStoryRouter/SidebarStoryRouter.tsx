import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import { createContext, type ReactNode, useContext, useState } from "react";

const StoryRouteContent = createContext<ReactNode>(null);

function StoryRoute() {
	return useContext(StoryRouteContent);
}

function createStoryRouter(path: string) {
	const rootRoute = createRootRoute({ component: StoryRoute });
	const anyPath = createRoute({ getParentRoute: () => rootRoute, path: "$" });
	return createRouter({
		routeTree: rootRoute.addChildren([anyPath]),
		history: createMemoryHistory({ initialEntries: [path] }),
	});
}

interface SidebarStoryRouterProps {
	/** The open route, for example `/workspace/<id>`. */
	path?: string;
	children: ReactNode;
}

/** A router that shows the story at every path, so a navigation never leaves it. */
export function SidebarStoryRouter({
	path = "/",
	children,
}: SidebarStoryRouterProps) {
	const [router] = useState(() => createStoryRouter(path));
	return (
		<StoryRouteContent.Provider value={children}>
			<RouterProvider router={router as never} />
		</StoryRouteContent.Provider>
	);
}
