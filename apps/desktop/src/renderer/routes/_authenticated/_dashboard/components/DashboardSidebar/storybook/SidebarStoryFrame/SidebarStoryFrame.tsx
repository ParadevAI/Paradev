import { type ReactNode, useMemo, useState } from "react";
import { useCollections } from "renderer/routes/_authenticated/providers/CollectionsProvider";
import {
	DEFAULT_V2_USER_PREFERENCES,
	type StoredSidebarCustomLane,
} from "renderer/routes/_authenticated/providers/CollectionsProvider/dashboardSidebarLocal/schema";
import { HostWorkspacesContext } from "renderer/routes/_authenticated/providers/HostWorkspacesProvider";
import { LocalHostServiceContext } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import { TagFolderWorkspacesContext } from "renderer/routes/_authenticated/providers/TagFolderWorkspacesProvider";
import { DashboardSidebarHoverCardOverlay } from "../../components/DashboardSidebarHoverCardOverlay";
import { DashboardSidebarSectionRenameProvider } from "../../components/DashboardSidebarSectionRenameContext";
import { DashboardSidebarActionsProvider } from "../../providers/DashboardSidebarActionsProvider";
import { DashboardSidebarCustomLanesProvider } from "../../providers/DashboardSidebarCustomLanesProvider";
import { DashboardSidebarHoverProvider } from "../../providers/DashboardSidebarHoverProvider";
import { DashboardSidebarSelectionProvider } from "../../providers/DashboardSidebarSelectionProvider";
import {
	DashboardSidebarWorkspaceStatusProvider,
	type SidebarStatusWorkspaceRef,
} from "../../providers/DashboardSidebarWorkspaceStatusProvider";
import type {
	DashboardSidebarPinnedWorkspace,
	DashboardSidebarProject,
	DashboardSidebarProjectChild,
} from "../../types";
import { collectSelectableWorkspaceIds } from "../../utils/collectSelectableWorkspaceIds";
import { getProjectChildrenWorkspaces } from "../../utils/projectChildren";
import { SidebarStoryRouter } from "../fixtures/SidebarStoryRouter";
import {
	type SidebarStoryLaneContents,
	SidebarStoryLanes,
} from "./components/SidebarStoryLanes";

type AgentStatus = SidebarStatusWorkspaceRef["reportedStatus"];

const HOST_WORKSPACES = {
	workspaces: [],
	isReady: true,
	hostsSettled: true,
	cache: {
		resolveHostUrl: () => null,
		isSandboxHost: () => false,
		upsertWorkspace: () => {},
		removeWorkspace: () => {},
		invalidateHost: () => {},
		hasLiveTargets: false,
		refetchAll: async () => {},
	},
};

const LOCAL_HOST_SERVICE = {
	machineId: "story-machine",
	activeHostUrl: null,
	activeOrganizationId: "story-organization",
	activeOrganizationName: "Acme",
	hostServiceStatus: "running" as const,
	waitForHostReady: async () => null,
};

const TAG_FOLDER_WORKSPACES = {
	workspaces: [],
	cloudWorkspaceIds: new Set<string>(),
	isReady: true,
};

interface SidebarStoryFrameProps {
	projects?: DashboardSidebarProject[];
	pinnedWorkspaces?: DashboardSidebarPinnedWorkspace[];
	sessionChildren?: DashboardSidebarProjectChild[];
	customLanes?: StoredSidebarCustomLane[];
	filterQuery?: string;
	activeWorkspaceId?: string | null;
	/** What the agent of a workspace reports, by workspace id. */
	agentStatuses?: Record<string, AgentStatus>;
	isSidebarCollapsed?: boolean;
	isDragDisabled?: boolean;
	onReorderProjects?: (projectIds: string[]) => void;
	/** A function gets the rows of each lane, split as the app splits them. */
	children: ReactNode | ((contents: SidebarStoryLaneContents) => ReactNode);
}

/** The contexts the sidebar reads in the app, filled from fixture data. */
export function SidebarStoryFrame({
	projects = [],
	pinnedWorkspaces = [],
	sessionChildren = [],
	customLanes = [],
	filterQuery = "",
	activeWorkspaceId = null,
	agentStatuses = {},
	isSidebarCollapsed = false,
	isDragDisabled = false,
	onReorderProjects = () => {},
	children,
}: SidebarStoryFrameProps) {
	const collections = useCollections();
	useState(() => {
		if (customLanes.length === 0) return;
		if (collections.userPreferences.has(DEFAULT_V2_USER_PREFERENCES.id)) return;
		collections.userPreferences.insert({
			...DEFAULT_V2_USER_PREFERENCES,
			sidebarProjectGroups: customLanes,
		});
	});
	const statusWorkspaces = useMemo<SidebarStatusWorkspaceRef[]>(() => {
		const byId = new Map<string, SidebarStatusWorkspaceRef>();
		for (const workspace of [
			...pinnedWorkspaces,
			...getProjectChildrenWorkspaces(sessionChildren),
			...projects.flatMap((project) =>
				getProjectChildrenWorkspaces(project.children),
			),
		]) {
			byId.set(workspace.id, {
				id: workspace.id,
				hostId: workspace.hostId,
				reportedStatus: agentStatuses[workspace.id] ?? null,
				reportedAt: workspace.updatedAt.getTime(),
			});
		}
		return [...byId.values()];
	}, [pinnedWorkspaces, sessionChildren, projects, agentStatuses]);
	const selectableWorkspaceIds = useMemo(
		() =>
			collectSelectableWorkspaceIds([
				...projects.map((project) => ({
					isCollapsed: project.isCollapsed,
					children: project.children,
				})),
				{ isCollapsed: false, children: sessionChildren },
			]),
		[projects, sessionChildren],
	);

	return (
		<SidebarStoryRouter
			path={activeWorkspaceId ? `/workspace/${activeWorkspaceId}` : "/"}
		>
			<LocalHostServiceContext.Provider value={LOCAL_HOST_SERVICE}>
				<HostWorkspacesContext.Provider value={HOST_WORKSPACES}>
					<TagFolderWorkspacesContext.Provider value={TAG_FOLDER_WORKSPACES}>
						<DashboardSidebarActionsProvider>
							<DashboardSidebarCustomLanesProvider>
								<DashboardSidebarSelectionProvider
									availableWorkspaceIds={selectableWorkspaceIds}
									activeWorkspaceId={activeWorkspaceId}
								>
									<DashboardSidebarSectionRenameProvider>
										<DashboardSidebarHoverProvider>
											<DashboardSidebarWorkspaceStatusProvider
												workspaces={statusWorkspaces}
												activeWorkspaceId={activeWorkspaceId}
											>
												<DashboardSidebarHoverCardOverlay>
													<SidebarStoryLanes
														projects={projects}
														pinnedWorkspaces={pinnedWorkspaces}
														sessionChildren={sessionChildren}
														filterQuery={filterQuery}
														isSidebarCollapsed={isSidebarCollapsed}
														isDragDisabled={isDragDisabled}
														onReorderProjects={onReorderProjects}
													>
														{children}
													</SidebarStoryLanes>
												</DashboardSidebarHoverCardOverlay>
											</DashboardSidebarWorkspaceStatusProvider>
										</DashboardSidebarHoverProvider>
									</DashboardSidebarSectionRenameProvider>
								</DashboardSidebarSelectionProvider>
							</DashboardSidebarCustomLanesProvider>
						</DashboardSidebarActionsProvider>
					</TagFolderWorkspacesContext.Provider>
				</HostWorkspacesContext.Provider>
			</LocalHostServiceContext.Provider>
		</SidebarStoryRouter>
	);
}
