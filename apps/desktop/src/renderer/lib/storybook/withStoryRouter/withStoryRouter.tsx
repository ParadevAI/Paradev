import type { Decorator } from "@storybook/react-vite";
import {
	createMemoryHistory,
	createRootRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import { useState } from "react";

/**
 * A memory router at `path`, for components that render `Link` or call
 * `useNavigate`. Links change the story's location and do not leave the frame.
 */
export function withStoryRouter(path = "/"): Decorator {
	return (Story) => {
		const [router] = useState(() =>
			createRouter({
				routeTree: createRootRoute({ component: () => <Story /> }),
				history: createMemoryHistory({ initialEntries: [path] }),
			}),
		);
		return <RouterProvider router={router} />;
	};
}
