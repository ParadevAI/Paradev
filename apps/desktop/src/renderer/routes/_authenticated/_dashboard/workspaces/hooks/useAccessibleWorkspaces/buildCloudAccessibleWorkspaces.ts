import { isArchivedCloudWorkspaceStatus } from "@superset/shared/cloud-workspace-status";
import type { CloudWorkspaceRow } from "renderer/hooks/useCloudWorkspaces";
import type { CloudPullRequestStatus } from "renderer/routes/_authenticated/_dashboard/hooks/useCloudPullRequests";
import type { CloudSidebarEntry } from "renderer/routes/_authenticated/_dashboard/stores/cloudSidebarStore";
import {
	isInCloudSidebar,
	isMyCloudWorkspace,
} from "renderer/routes/_authenticated/_dashboard/utils/buildCloudSidebar";
import { cloudRowDisplayState } from "renderer/routes/_authenticated/_dashboard/utils/cloudRowDisplayState";
import { placeCloudWorkspaces } from "renderer/routes/_authenticated/_dashboard/utils/placeCloudWorkspaces";
import { toPullRequestDisplayState } from "renderer/routes/_authenticated/_dashboard/utils/toPullRequestDisplayState";
import { getWorkspaceDisplayName } from "renderer/utils/getWorkspaceDisplayName";
import type { AccessibleV2Workspace, WorkspacePrSummary } from "./types";

export type CloudAccessibleWorkspaceInput = Pick<
	CloudWorkspaceRow,
	| "id"
	| "name"
	| "branch"
	| "status"
	| "failureReason"
	| "agentStatus"
	| "agentStatusAt"
	| "createdBy"
	| "createdAt"
	| "updatedAt"
	| "deletedAt"
>;

export interface BuildCloudAccessibleWorkspacesParams {
	cloudWorkspaces: CloudAccessibleWorkspaceInput[];
	userId: string | null;
	/** Projects a host serves, so a cloud row files under the one with its repo. */
	projects: {
		id: string;
		name: string;
		iconUrl: string | null;
		githubOwner: string | null;
		githubRepoName: string | null;
	}[];
	repoFullNameById: ReadonlyMap<string, string>;
	/** Per cloud workspace id, the one to show first. */
	pullRequestsById: ReadonlyMap<string, readonly CloudPullRequestStatus[]>;
	/** Who opted a teammate's row into their sidebar. */
	sidebarEntries: Record<string, CloudSidebarEntry>;
	/** workspaceId → the reported status timestamp the user has seen. */
	workspaceSeenAt: Record<string, number>;
	/** Workspaces marked unread from the sidebar. */
	manualUnread: Record<string, true>;
	unknownRepoProjectName: string;
	/** What the Where column calls the cloud. */
	cloudHostName: string;
}

function toPrSummary(pullRequest: CloudPullRequestStatus): WorkspacePrSummary {
	return {
		prNumber: pullRequest.number,
		title: pullRequest.title,
		url: pullRequest.url,
		state: toPullRequestDisplayState(pullRequest),
		checksStatus: pullRequest.checksStatus,
		reviewDecision: pullRequest.reviewDecision ?? "pending",
		checks: pullRequest.checks.map((check) => ({
			name: check.name,
			status: check.status,
			url: check.url ?? undefined,
		})),
		mergedAt: pullRequest.mergedAt?.getTime() ?? null,
	};
}

/**
 * Turns the cloud workspace list into rows the Workspaces view can show
 * beside host rows, filed under the same projects the sidebar uses.
 */
export function buildCloudAccessibleWorkspaces({
	cloudWorkspaces,
	userId,
	projects,
	repoFullNameById,
	pullRequestsById,
	sidebarEntries,
	workspaceSeenAt,
	manualUnread,
	unknownRepoProjectName,
	cloudHostName,
}: BuildCloudAccessibleWorkspacesParams): AccessibleV2Workspace[] {
	const { placed } = placeCloudWorkspaces({
		workspaces: cloudWorkspaces,
		projects,
		repoFullNameById,
		unknownRepoProjectName,
	});
	return placed.map(({ workspace, project }): AccessibleV2Workspace => {
		const pullRequest = pullRequestsById.get(workspace.id)?.[0];
		const pr = pullRequest ? toPrSummary(pullRequest) : null;
		const isArchived = isArchivedCloudWorkspaceStatus(workspace.status);
		const reportedAt = workspace.agentStatusAt?.getTime() ?? null;
		const { sandbox, agentStatus } = cloudRowDisplayState(workspace, {
			seenAt: workspaceSeenAt[workspace.id],
			isMarkedUnread: Boolean(manualUnread[workspace.id]),
		});
		return {
			id: workspace.id,
			name: getWorkspaceDisplayName(workspace),
			branch: workspace.branch,
			type: "worktree",
			createdAt: workspace.createdAt,
			createdByUserId: workspace.createdBy?.userId ?? null,
			createdByName: workspace.createdBy?.name ?? null,
			createdByImage: workspace.createdBy?.image ?? null,
			isCreatedByCurrentUser: isMyCloudWorkspace(workspace, userId),
			projectId: project.id,
			projectName: project.name,
			projectIconUrl: project.iconUrl,
			hostId: workspace.id,
			hostName: cloudHostName,
			hostIsOnline: true,
			hostType: "cloud",
			isInSidebar: isInCloudSidebar(
				workspace,
				sidebarEntries[workspace.id],
				userId,
			),
			pr,
			agentStatus,
			lastAgentEventAt: reportedAt,
			diffStats: null,
			sandbox,
			seenMarks: { terminals: [], reportedAt },
			archivedAt: isArchived
				? (workspace.deletedAt ?? workspace.updatedAt).getTime()
				: null,
			archiveReason: isArchived
				? pr?.state === "merged"
					? "merged"
					: "deleted"
				: null,
		};
	});
}
