import {
	createMemoryHistory,
	createRootRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import { type ReactNode, useState } from "react";

interface StoryRouterProps {
	children: ReactNode;
	initialPath?: string;
}

/** Gives `Link` and `useNavigate` a memory router, so a story never changes the page URL. */
export function StoryRouter({ children, initialPath = "/" }: StoryRouterProps) {
	const [router] = useState(() =>
		createRouter({
			routeTree: createRootRoute({ component: () => children }),
			history: createMemoryHistory({ initialEntries: [initialPath] }),
		}),
	);
	return <RouterProvider router={router} />;
}
