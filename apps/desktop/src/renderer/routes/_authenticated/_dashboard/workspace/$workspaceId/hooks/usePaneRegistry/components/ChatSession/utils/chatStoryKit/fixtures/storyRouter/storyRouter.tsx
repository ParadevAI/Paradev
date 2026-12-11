import type { Decorator } from "@storybook/react-vite";
import {
	createMemoryHistory,
	createRootRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import { type ReactNode, useState } from "react";

function StoryRouter({ children }: { children: ReactNode }) {
	const [router] = useState(() =>
		createRouter({
			routeTree: createRootRoute({ component: () => children }),
			history: createMemoryHistory({ initialEntries: ["/"] }),
		}),
	);
	return <RouterProvider router={router} />;
}

/** A router with one empty route, for components that only call `useNavigate`. */
export const withStoryRouter: Decorator = (Story) => (
	<StoryRouter>
		<Story />
	</StoryRouter>
);
