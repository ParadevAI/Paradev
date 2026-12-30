import type { Decorator } from "@storybook/react-vite";
import type { ComponentProps } from "react";
import { StoryRouter } from "renderer/lib/storybook/StoryRouter";
import { offlineHost } from "renderer/lib/storybook/storyOfflineHost";
import { TagFolderWorkspacesContext } from "renderer/routes/_authenticated/providers/TagFolderWorkspacesProvider";

const NO_TAG_FOLDERS: ComponentProps<
	typeof TagFolderWorkspacesContext.Provider
>["value"] = {
	workspaces: [],
	cloudWorkspaceIds: new Set(),
	isReady: true,
};

export const boardStoryFrame: Decorator = (Story, context) => (
	<StoryRouter>
		<TagFolderWorkspacesContext.Provider value={NO_TAG_FOLDERS}>
			{offlineHost(Story, context)}
		</TagFolderWorkspacesContext.Provider>
	</StoryRouter>
);
