import {
	type AnyRoute,
	createMemoryHistory,
	createRootRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import { type ReactNode, useState } from "react";

type StoryRouterProps = { initialPath?: string } & (
	| { children: ReactNode; createRouteTree?: never }
	| { children?: never; createRouteTree: () => AnyRoute }
);

/** Gives `Link` and `useNavigate` a memory router, so a story never changes the page URL. */
export function StoryRouter({
	children,
	createRouteTree,
	initialPath = "/",
}: StoryRouterProps) {
	const [router] = useState(() =>
		createRouter({
			routeTree:
				createRouteTree?.() ?? createRootRoute({ component: () => children }),
			history: createMemoryHistory({ initialEntries: [initialPath] }),
		}),
	);
	return <RouterProvider router={router} />;
}
