import type { HostIconName } from "@superset/shared/host-appearance";
import type { CloudSandboxState } from "renderer/routes/_authenticated/_dashboard/utils/cloudRowDisplayState";
import type { WorkspaceTransactionSnapshot } from "renderer/stores/workspace-creates";

export type DashboardSidebarWorkspaceHostType =
	| "local-device"
	| "remote-device"
	| "cloud";

export type DashboardSidebarWorkspaceType = "local" | "worktree" | "session";

export type DashboardSidebarWorkspaceIndentation =
	| "top-level"
	| "workspace"
	| "grouped";

export interface DashboardSidebarWorkspacePullRequestCheck {
	name: string;
	status: "success" | "failure" | "pending" | "skipped" | "cancelled";
	url: string | null;
}

export interface DashboardSidebarWorkspacePullRequest {
	url: string;
	number: number;
	title: string;
	state: "open" | "merged" | "closed" | "draft" | "queued";
	reviewDecision: "approved" | "changes_requested" | "pending" | null;
	requestedReviewers?: string[];
	checksStatus: "success" | "failure" | "pending" | "none";
	checks: DashboardSidebarWorkspacePullRequestCheck[];
}

export interface DashboardSidebarWorkspaceCreator {
	userId: string;
	name: string;
	image: string | null;
}

export interface DashboardSidebarWorkspace {
	id: string;
	/** Null for project-less "session" workspaces. */
	projectId: string | null;
	hostId: string;
	hostType: DashboardSidebarWorkspaceHostType;
	type: DashboardSidebarWorkspaceType;
	hostIsOnline: boolean | null;
	hostAppearance?: {
		hostName: string;
		icon: HostIconName | null;
		color: string | null;
	};
	accentColor: string | null;
	name: string;
	branch: string;
	pullRequest: DashboardSidebarWorkspacePullRequest | null;
	repoUrl: string | null;
	branchExistsOnRemote: boolean;
	previewUrl: string | null;
	needsRebase: boolean | null;
	behindCount: number | null;
	createdAt: Date;
	updatedAt: Date;
	/**
	 * Epoch ms of the newest agent lifecycle event, stamped by the workspace's
	 * host. Null when the host predates the column (rank by `updatedAt`).
	 * Unlike `updatedAt` it never moves on metadata writes.
	 */
	lastActivityAt: number | null;
	taskId: string | null;
	isPinned: boolean;
	pendingTransaction: WorkspaceTransactionSnapshot | null;
	/** Whether the signed-in user created it; null when the host doesn't say. */
	isMine: boolean | null;
	creator: DashboardSidebarWorkspaceCreator | null;
	sandbox: CloudSandboxState | null;
}

/**
 * A pinned workspace rendered in the sidebar's top-level Pinned section.
 * Carries its project's identity since the row renders outside any project
 * group.
 */
export type DashboardSidebarPinnedWorkspace = DashboardSidebarWorkspace & {
	/** Null for project-less "session" workspaces. */
	projectName: string | null;
	projectIconUrl: string | null;
};

export interface DashboardSidebarSection {
	id: string;
	projectId: string;
	name: string;
	createdAt: Date;
	isCollapsed: boolean;
	tabOrder: number;
	color: string | null;
	workspaces: DashboardSidebarWorkspace[];
}

/**
 * The Sessions lane: project-less workspaces and their tag folders, shaped
 * exactly like a project's children so the same list rendering and DnD
 * apply. Folder ids are keyed by the Sessions tag scope.
 */
export interface DashboardSidebarSessions {
	children: DashboardSidebarProjectChild[];
	/** Every session in render order (ungrouped and grouped), for flat consumers. */
	workspaces: DashboardSidebarWorkspace[];
}

export type DashboardSidebarProjectChild =
	| {
			type: "workspace";
			workspace: DashboardSidebarWorkspace;
	  }
	| {
			type: "section";
			section: DashboardSidebarSection;
	  };

/** A project hidden from the sidebar on this device; shown only in the restore list. */
export interface DashboardSidebarHiddenProject {
	id: string;
	name: string;
	iconUrl: string | null;
	color: string | null;
}

export interface DashboardSidebarProject {
	id: string;
	name: string;
	githubOwner: string | null;
	githubRepoName: string | null;
	iconUrl: string | null;
	/** Accent color as a `#rrggbb` hex, or null for the default. */
	color: string | null;
	createdAt: Date;
	updatedAt: Date;
	isCollapsed: boolean;
	/** The user-made sidebar section holding the project; null for the default list. */
	groupId: string | null;
	children: DashboardSidebarProjectChild[];
	/**
	 * A `cloud-repo` project stands in for a GitHub repo that no host has a
	 * checkout of; it exists only to hold that repo's cloud workspaces.
	 */
	kind?: "cloud-repo";
}

export type DashboardSidebarGithubHoldReason =
	| "unreachable"
	| "rate-limited"
	| "auth";

/**
 * Why a host's PR sweep is paused. Mirrors the host-service gate status:
 * existing PR chips stay, new pull requests cannot be detected until `until`.
 */
export interface DashboardSidebarGithubStatus {
	reason: DashboardSidebarGithubHoldReason;
	since: number;
	until: number;
	/** What the failing call reported. Absent from hosts older than the field. */
	detail?: string;
	unreachableAttempts?: number;
}

export interface DashboardSidebarGithubHold
	extends DashboardSidebarGithubStatus {
	machineId: string;
	hostName: string | null;
	isLocalHost: boolean;
}
