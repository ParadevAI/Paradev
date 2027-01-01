import { sortByLastAgentMessage } from "@superset/shared/cloud-workspace-groups";
import type { CloudWorkspaceRow } from "renderer/hooks/useCloudWorkspaces";
import type { CloudPullRequestStatus } from "renderer/routes/_authenticated/_dashboard/hooks/useCloudPullRequests";
import { isMyCloudWorkspace } from "renderer/routes/_authenticated/_dashboard/utils/buildCloudSidebar";
import { cloudRowDisplayState } from "renderer/routes/_authenticated/_dashboard/utils/cloudRowDisplayState";
import { cloudWorkspaceTitle } from "renderer/routes/_authenticated/_dashboard/utils/cloudWorkspaceTitle";
import { placeCloudWorkspaces } from "renderer/routes/_authenticated/_dashboard/utils/placeCloudWorkspaces";
import { toPullRequestDisplayState } from "renderer/routes/_authenticated/_dashboard/utils/toPullRequestDisplayState";
import { getWorkspaceDisplayName } from "renderer/utils/getWorkspaceDisplayName";
import type { DashboardSidebarWorkspace } from "../../types";

export type CloudSidebarWorkspaceInput = Pick<
	CloudWorkspaceRow,
	| "id"
	| "name"
	| "branch"
	| "createdAt"
	| "updatedAt"
	| "agentStatus"
	| "agentStatusAt"
	| "createdBy"
	| "status"
	| "failureReason"
	| "prompt"
>;

export interface BuildCloudSidebarWorkspacesParams {
	cloudWorkspaces: CloudSidebarWorkspaceInput[];
	userId: string | null;
	projects: {
		id: string;
		githubOwner: string | null;
		githubRepoName: string | null;
	}[];
	repoFullNameById: ReadonlyMap<string, string>;
	/** Live branch per cloud workspace id, for the ones whose sandbox is a host. */
	branchById: ReadonlyMap<string, string>;
	/** Per cloud workspace id, the one to show first. */
	pullRequestsById: ReadonlyMap<string, readonly CloudPullRequestStatus[]>;
	unknownRepoProjectName: string;
}

/**
 * Turns the cloud workspace list into sidebar rows. The caller passes only the
 * rows to show (the Cloud section's rule: mine, or opted in); they come back
 * latest agent message first, with the stand-in projects for repos no project has.
 */
export function buildCloudSidebarWorkspaces({
	cloudWorkspaces,
	userId,
	projects,
	repoFullNameById,
	branchById,
	pullRequestsById,
	unknownRepoProjectName,
}: BuildCloudSidebarWorkspacesParams) {
	const { placed, standIns } = placeCloudWorkspaces({
		workspaces: sortByLastAgentMessage(cloudWorkspaces),
		projects,
		repoFullNameById,
		unknownRepoProjectName,
	});
	const rowById = new Map<string, DashboardSidebarWorkspace>();
	for (const { workspace, project, repoFullName } of placed) {
		const branch = branchById.get(workspace.id) ?? workspace.branch;
		const pullRequest = pullRequestsById.get(workspace.id)?.[0];
		rowById.set(workspace.id, {
			id: workspace.id,
			projectId: project.id,
			hostId: workspace.id,
			hostType: "cloud",
			type: "worktree",
			hostIsOnline: null,
			accentColor: null,
			name: getWorkspaceDisplayName({
				name: cloudWorkspaceTitle(workspace),
				branch,
			}),
			branch,
			pullRequest: pullRequest
				? {
						url: pullRequest.url,
						number: pullRequest.number,
						title: pullRequest.title,
						state: toPullRequestDisplayState(pullRequest),
						reviewDecision: pullRequest.reviewDecision,
						checksStatus: pullRequest.checksStatus,
						checks: pullRequest.checks,
					}
				: null,
			repoUrl: repoFullName ? `https://github.com/${repoFullName}` : null,
			branchExistsOnRemote: repoFullName !== null,
			previewUrl: null,
			needsRebase: null,
			behindCount: null,
			createdAt: workspace.createdAt,
			updatedAt: workspace.updatedAt,
			lastActivityAt: (
				workspace.agentStatusAt ?? workspace.createdAt
			).getTime(),
			taskId: null,
			isPinned: false,
			pendingTransaction: null,
			isMine: isMyCloudWorkspace(workspace, userId),
			creator: workspace.createdBy,
			sandbox: cloudRowDisplayState(workspace).sandbox,
		});
	}
	return { rowById, repoProjects: standIns };
}
