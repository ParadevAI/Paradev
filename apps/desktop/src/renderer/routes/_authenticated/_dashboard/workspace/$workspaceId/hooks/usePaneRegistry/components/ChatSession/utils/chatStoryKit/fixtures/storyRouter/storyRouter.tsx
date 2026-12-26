import type { Decorator } from "@storybook/react-vite";
import { StoryRouter } from "renderer/lib/storybook/StoryRouter";

/** A router with one empty route, for components that only call `useNavigate`. */
export const withStoryRouter: Decorator = (Story) => (
	<StoryRouter>
		<Story />
	</StoryRouter>
);
