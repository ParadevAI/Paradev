import type { PullRequestThreads } from "@superset/shared/pull-request-github";
import {
	WorkspaceClientContext,
	workspaceTrpc,
} from "@superset/workspace-client";
import { useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import {
	answeringLink,
	type StoryAnswers,
} from "renderer/lib/storybook/answeringLink";
import { StoryRouter } from "renderer/lib/storybook/StoryRouter";
import { pullRequestThreadsQueryKey } from "renderer/routes/_authenticated/_dashboard/pull-requests/utils/pullRequestClient";
import { useCollections } from "renderer/routes/_authenticated/providers/CollectionsProvider";
import {
	type WorkspaceSidebarTab,
	workspaceLocalStateSchema,
} from "renderer/routes/_authenticated/providers/CollectionsProvider/dashboardSidebarLocal/schema";
import { TagFolderWorkspacesContext } from "renderer/routes/_authenticated/providers/TagFolderWorkspacesProvider";
import { WorkspaceGitStatusProvider } from "../../../providers/WorkspaceGitStatusProvider";
import {
	answers,
	projectId,
	pullRequest,
	threads,
	workspaceId,
} from "../fixtures";

export interface SidebarState {
	tab?: WorkspaceSidebarTab;
	width?: number;
	overrides?: StoryAnswers;
	comments?: PullRequestThreads;
}

export function WorkspaceSidebarFrame({
	tab = "changes",
	width = 340,
	overrides,
	comments = threads,
	children,
}: SidebarState & { children: ReactNode }) {
	const collections = useCollections();
	const queryClient = useQueryClient();
	const [client] = useState(() => {
		if (!collections.workspaceLocalState.has(workspaceId)) {
			collections.workspaceLocalState.insert(
				workspaceLocalStateSchema.parse({
					workspaceId,
					createdAt: "2026-12-04T15:00:00Z",
					sidebarState: { projectId, activeTab: tab },
					paneLayout: { version: 1, tabs: [], activeTabId: null },
				}),
			);
		}
		queryClient.setQueryData(
			pullRequestThreadsQueryKey({
				repoFullName: `${pullRequest.repoOwner}/${pullRequest.repoName}`,
				prNumber: pullRequest.number,
				organizationId: collections.activeOrganizationId,
			}),
			comments,
		);
		return workspaceTrpc.createClient({
			links: [answeringLink({ ...answers, ...overrides })],
		});
	});
	return (
		<StoryRouter>
			<TagFolderWorkspacesContext.Provider
				value={{ workspaces: [], cloudWorkspaceIds: new Set(), isReady: true }}
			>
				<WorkspaceClientContext.Provider
					value={{
						trpcClient: client,
						queryClient,
						hostUrl: "",
						getWsToken: () => null,
					}}
				>
					<workspaceTrpc.Provider queryClient={queryClient} client={client}>
						<WorkspaceGitStatusProvider workspaceId={workspaceId}>
							<div
								className="h-[min(700px,85vh)] max-w-full border border-border"
								style={{ width }}
							>
								{children}
							</div>
						</WorkspaceGitStatusProvider>
					</workspaceTrpc.Provider>
				</WorkspaceClientContext.Provider>
			</TagFolderWorkspacesContext.Provider>
		</StoryRouter>
	);
}
