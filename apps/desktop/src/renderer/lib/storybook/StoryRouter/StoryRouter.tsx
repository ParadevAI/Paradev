import {
	createMemoryHistory,
	createRootRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import { createContext, type ReactNode, useContext, useState } from "react";

const StoryContent = createContext<ReactNode>(null);

function StoryRoot() {
	return useContext(StoryContent);
}

/** A memory router for a component that renders `Link` or calls `useNavigate`. Links do not leave the story. */
export function StoryRouter({ children }: { children: ReactNode }) {
	const [router] = useState(() =>
		createRouter({
			routeTree: createRootRoute({ component: StoryRoot }),
			history: createMemoryHistory({ initialEntries: ["/"] }),
		}),
	);
	return (
		<StoryContent.Provider value={children}>
			<RouterProvider router={router} />
		</StoryContent.Provider>
	);
}
