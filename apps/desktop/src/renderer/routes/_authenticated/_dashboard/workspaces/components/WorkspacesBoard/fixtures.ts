import { cloudRowDisplayState } from "renderer/routes/_authenticated/_dashboard/utils/cloudRowDisplayState";
import type {
	AccessibleV2Workspace,
	WorkspacePrSummary,
} from "renderer/routes/_authenticated/_dashboard/workspaces/hooks/useAccessibleWorkspaces";

export const NOW = new Date("2026-12-04T20:00:00Z");

function minutesAgo(minutes: number): Date {
	return new Date(NOW.getTime() - minutes * 60_000);
}

function sandbox(status: "asleep" | "failed" | "provisioning") {
	return cloudRowDisplayState({
		status,
		failureReason: null,
		agentStatus: null,
		agentStatusAt: null,
	}).sandbox;
}

function pullRequest(
	overrides: Pick<WorkspacePrSummary, "prNumber" | "title" | "state"> &
		Partial<WorkspacePrSummary>,
): WorkspacePrSummary {
	return {
		url: `https://github.com/paradevai/paradev/pull/${overrides.prNumber}`,
		checksStatus: "none",
		checks: [],
		reviewDecision: "pending",
		mergedAt: null,
		...overrides,
	};
}

export function boardWorkspace(
	overrides: Pick<AccessibleV2Workspace, "id" | "name"> &
		Partial<AccessibleV2Workspace>,
): AccessibleV2Workspace {
	return {
		branch: `kiet/${overrides.id}`,
		type: "worktree",
		createdAt: minutesAgo(180),
		createdByUserId: "kiet",
		createdByName: "Kiet Ho",
		createdByImage: null,
		isCreatedByCurrentUser: true,
		projectId: "paradev",
		projectName: "paradev",
		projectIconUrl: null,
		hostId: "story-machine",
		hostName: "Kiet's MacBook Pro",
		hostType: "local-device",
		hostIsOnline: true,
		isInSidebar: false,
		agentStatus: "idle",
		lastAgentEventAt: null,
		pr: null,
		diffStats: null,
		sandbox: null,
		seenMarks: { terminals: [] },
		archivedAt: null,
		archiveReason: null,
		...overrides,
	};
}

export const idleWorkspace = boardWorkspace({
	id: "rename-host-settings-tabs",
	name: "Rename host settings tabs",
	createdAt: minutesAgo(26 * 60),
	diffStats: { additions: 42, deletions: 7, fileCount: 3 },
});

export const mainCheckout = boardWorkspace({
	id: "main-checkout",
	name: "main",
	branch: "main",
	type: "local",
	createdAt: minutesAgo(9 * 24 * 60),
	isInSidebar: true,
});

export const workingWorkspace = boardWorkspace({
	id: "search-projects",
	name: "Search projects",
	branch: "lee/search-projects",
	createdAt: minutesAgo(95),
	lastAgentEventAt: minutesAgo(2).getTime(),
	createdByUserId: "lee",
	createdByName: "Lee Kim",
	isCreatedByCurrentUser: false,
	hostId: "lee-mac-studio",
	hostName: "Lee's Mac Studio",
	hostType: "remote-device",
	agentStatus: "working",
	diffStats: { additions: 318, deletions: 54, fileCount: 12 },
});

export const provisioningSession = boardWorkspace({
	id: "nightly-dependency-audit",
	name: "Nightly dependency audit",
	type: "session",
	createdAt: minutesAgo(1),
	projectId: null,
	projectName: null,
	hostId: "nightly-dependency-audit",
	hostName: "Cloud",
	hostType: "cloud",
	sandbox: sandbox("provisioning"),
});

export const needsPermissionWorkspace = boardWorkspace({
	id: "fix-relay-reconnect-loop",
	name: "Fix relay reconnect loop",
	createdAt: minutesAgo(240),
	lastAgentEventAt: minutesAgo(12).getTime(),
	agentStatus: "permission",
	diffStats: { additions: 86, deletions: 140, fileCount: 5 },
});

export const failedSandboxSession = boardWorkspace({
	id: "triage-sentry-spike",
	name: "Triage the Sentry spike in host-service",
	type: "session",
	createdAt: minutesAgo(47),
	projectId: null,
	projectName: null,
	hostId: "triage-sentry-spike",
	hostName: "Cloud",
	hostType: "cloud",
	sandbox: sandbox("failed"),
});

export const finishedWorkspace = boardWorkspace({
	id: "board-column-icons",
	name: "Board column icons",
	createdAt: minutesAgo(300),
	lastAgentEventAt: minutesAgo(33).getTime(),
	agentStatus: "review",
	seenMarks: {
		terminals: [
			{ terminalId: "terminal-1", lastEventAt: minutesAgo(33).getTime() },
		],
	},
	diffStats: { additions: 57, deletions: 12, fileCount: 4 },
});

export const checksRunningWorkspace = boardWorkspace({
	id: "archive-retention-setting",
	name: "Archive retention setting",
	createdAt: minutesAgo(3 * 24 * 60),
	lastAgentEventAt: minutesAgo(75).getTime(),
	isInSidebar: true,
	pr: pullRequest({
		prNumber: 11652,
		title: "Archive retention setting",
		state: "open",
		checksStatus: "pending",
		checks: [
			{ name: "Lint", status: "success" },
			{ name: "Typecheck", status: "success" },
			{ name: "Test", status: "pending" },
			{ name: "Stories", status: "pending" },
			{ name: "Build", status: "pending" },
			{ name: "Deploy preview", status: "skipped" },
		],
	}),
	diffStats: { additions: 412, deletions: 96, fileCount: 18 },
});

export const checksFailedCloudWorkspace = boardWorkspace({
	id: "storybook-layout-checks",
	name: "Storybook layout checks",
	branch: "avi/storybook-layout-checks",
	createdAt: minutesAgo(2 * 24 * 60),
	lastAgentEventAt: minutesAgo(20 * 60).getTime(),
	createdByUserId: "avi",
	createdByName: "Avi Chen",
	isCreatedByCurrentUser: false,
	hostId: "storybook-layout-checks",
	hostName: "Cloud",
	hostType: "cloud",
	sandbox: sandbox("asleep"),
	pr: pullRequest({
		prNumber: 11688,
		title: "Storybook layout checks",
		state: "draft",
		checksStatus: "failure",
		checks: [{ name: "Stories", status: "failure" }],
	}),
	diffStats: { additions: 1240, deletions: 12080, fileCount: 61 },
});

export const mergedWorkspace = boardWorkspace({
	id: "compact-relative-times",
	name: "Compact relative times",
	createdAt: minutesAgo(6 * 24 * 60),
	lastAgentEventAt: minutesAgo(2 * 24 * 60).getTime(),
	pr: pullRequest({
		prNumber: 11590,
		title: "Compact relative times",
		state: "merged",
		checksStatus: "success",
		reviewDecision: "approved",
		mergedAt: minutesAgo(2 * 24 * 60).getTime(),
	}),
});

export const liveWorkspaces = [
	idleWorkspace,
	mainCheckout,
	workingWorkspace,
	provisioningSession,
	needsPermissionWorkspace,
	failedSandboxSession,
	finishedWorkspace,
	checksRunningWorkspace,
	checksFailedCloudWorkspace,
];

const AGENT_RUNS = [
	"Migrate settings store to zod 4",
	"Translate onboarding strings to Japanese",
	"Split usage router by period",
	"Add retry to relay handshake",
	"Remove the legacy tabs store",
	"Profile sidebar render on filter change",
	"Port terminal parking to the pane registry",
	"Write stories for the archived list",
	"Cut the host-service cold start",
	"Add tag folders to the CLI",
	"Trim the desktop bundle",
	"Audit deep link handlers",
];

export const manyWorkingWorkspaces = AGENT_RUNS.map((name, index) =>
	boardWorkspace({
		id: `agent-run-${index + 1}`,
		name,
		createdAt: minutesAgo(60 + index),
		lastAgentEventAt: minutesAgo(index + 1).getTime(),
		agentStatus: "working",
	}),
);
