import type { SidebarProjectGroup } from "renderer/routes/_authenticated/providers/CollectionsProvider/dashboardSidebarLocal/schema";
import type {
	DashboardSidebarHiddenProject,
	DashboardSidebarPinnedWorkspace,
	DashboardSidebarProject,
	DashboardSidebarProjectChild,
	DashboardSidebarSection,
	DashboardSidebarWorkspace,
	DashboardSidebarWorkspacePullRequest,
} from "./types";

const CREATED_AT = new Date("2026-12-01T09:00:00.000Z");
const UPDATED_AT = new Date("2026-12-10T16:30:00.000Z");
const LOCAL_HOST_ID = "host-macbook";

export function storyWorkspace(
	overrides: Partial<DashboardSidebarWorkspace> &
		Pick<DashboardSidebarWorkspace, "id" | "name">,
): DashboardSidebarWorkspace {
	return {
		projectId: "project-billing",
		hostId: LOCAL_HOST_ID,
		hostType: "local-device",
		type: "worktree",
		hostIsOnline: true,
		accentColor: null,
		branch: overrides.id,
		pullRequest: null,
		repoUrl: "https://github.com/acme/billing-service",
		branchExistsOnRemote: true,
		previewUrl: null,
		needsRebase: false,
		behindCount: 0,
		createdAt: CREATED_AT,
		updatedAt: UPDATED_AT,
		lastActivityAt: UPDATED_AT.getTime(),
		taskId: null,
		isPinned: false,
		pendingTransaction: null,
		isMine: true,
		creator: null,
		sandboxStatus: null,
		...overrides,
	};
}

export function storyPullRequest(
	overrides: Partial<DashboardSidebarWorkspacePullRequest> = {},
): DashboardSidebarWorkspacePullRequest {
	return {
		url: "https://github.com/acme/billing-service/pull/482",
		number: 482,
		title: "Retry failed invoice webhooks",
		state: "open",
		reviewDecision: "pending",
		checksStatus: "success",
		checks: [{ name: "Test", status: "success", url: null }],
		...overrides,
	};
}

function workspaceChild(
	workspace: DashboardSidebarWorkspace,
): DashboardSidebarProjectChild {
	return { type: "workspace", workspace };
}

function storySection(
	overrides: Partial<DashboardSidebarSection> &
		Pick<DashboardSidebarSection, "id" | "name" | "workspaces">,
): DashboardSidebarSection {
	return {
		projectId: "project-billing",
		createdAt: CREATED_AT,
		isCollapsed: false,
		tabOrder: 0,
		color: null,
		...overrides,
	};
}

function storyProject(
	overrides: Partial<DashboardSidebarProject> &
		Pick<DashboardSidebarProject, "id" | "name" | "children">,
): DashboardSidebarProject {
	return {
		githubOwner: "acme",
		githubRepoName: overrides.id.replace("project-", ""),
		iconUrl: null,
		color: null,
		createdAt: CREATED_AT,
		updatedAt: UPDATED_AT,
		isCollapsed: false,
		groupId: null,
		...overrides,
	};
}

export const WEBHOOK_RETRIES = storyWorkspace({
	id: "workspace-webhook-retries",
	name: "Retry failed invoice webhooks",
	branch: "retry-invoice-webhooks",
	pullRequest: storyPullRequest(),
});

export const TAX_ROUNDING = storyWorkspace({
	id: "workspace-tax-rounding",
	name: "Fix tax rounding on refunds",
	branch: "fix-tax-rounding",
});

export const MAIN_CHECKOUT = storyWorkspace({
	id: "workspace-billing-main",
	name: "main",
	branch: "main",
	type: "local",
});

export const CLOUD_MIGRATION = storyWorkspace({
	id: "workspace-ledger-migration",
	name: "Move ledger to the new schema",
	branch: "ledger-schema-v2",
	hostId: "workspace-ledger-migration",
	hostType: "cloud",
	pullRequest: storyPullRequest({
		number: 479,
		title: "Move ledger to the new schema",
		state: "draft",
		checksStatus: "pending",
	}),
});

export const REVIEW_FOLDER = storySection({
	id: "section-in-review",
	name: "In review",
	workspaces: [
		storyWorkspace({
			id: "workspace-dunning-emails",
			name: "Dunning email templates",
			branch: "dunning-emails",
			pullRequest: storyPullRequest({
				number: 471,
				title: "Dunning email templates",
				reviewDecision: "approved",
			}),
		}),
		storyWorkspace({
			id: "workspace-proration",
			name: "Proration for plan changes",
			branch: "plan-proration",
			pullRequest: storyPullRequest({
				number: 468,
				title: "Proration for plan changes",
				checksStatus: "failure",
				checks: [{ name: "Test", status: "failure", url: null }],
			}),
		}),
	],
});

export const BILLING_PROJECT = storyProject({
	id: "project-billing",
	name: "Billing service",
	children: [
		workspaceChild(MAIN_CHECKOUT),
		workspaceChild(WEBHOOK_RETRIES),
		workspaceChild(TAX_ROUNDING),
		workspaceChild(CLOUD_MIGRATION),
	],
});

export const BILLING_PROJECT_WITH_FOLDERS = storyProject({
	...BILLING_PROJECT,
	children: [
		workspaceChild(MAIN_CHECKOUT),
		workspaceChild(WEBHOOK_RETRIES),
		{ type: "section", section: REVIEW_FOLDER },
		{
			type: "section",
			section: storySection({
				id: "section-parked",
				name: "Parked",
				isCollapsed: true,
				tabOrder: 1,
				workspaces: [TAX_ROUNDING],
			}),
		},
	],
});

export const EMPTY_PROJECT = storyProject({
	id: "project-design-tokens",
	name: "Design tokens",
	children: [],
});

const DOCS_REDIRECTS = storyWorkspace({
	id: "workspace-docs-redirects",
	projectId: "project-docs",
	name: "Redirect the old API reference",
	branch: "api-reference-redirects",
	repoUrl: "https://github.com/acme/docs",
});

export const DOCS_PROJECT = storyProject({
	id: "project-docs",
	name: "Documentation site",
	color: "#3b82f6",
	children: [
		workspaceChild(
			storyWorkspace({
				id: "workspace-docs-main",
				projectId: "project-docs",
				name: "main",
				branch: "main",
				type: "local",
				repoUrl: "https://github.com/acme/docs",
			}),
		),
		workspaceChild(DOCS_REDIRECTS),
	],
});

export const MOBILE_PROJECT = storyProject({
	id: "project-mobile",
	name: "Mobile app",
	isCollapsed: true,
	children: [
		workspaceChild(
			storyWorkspace({
				id: "workspace-push-permissions",
				projectId: "project-mobile",
				name: "Ask for push permission after sign-in",
				branch: "push-permission-prompt",
				repoUrl: "https://github.com/acme/mobile",
			}),
		),
	],
});

export const PROJECTS: DashboardSidebarProject[] = [
	BILLING_PROJECT,
	DOCS_PROJECT,
	MOBILE_PROJECT,
];

export const PINNED_WORKSPACE: DashboardSidebarPinnedWorkspace = {
	...storyWorkspace({
		id: "workspace-checkout-latency",
		name: "Checkout latency investigation",
		branch: "checkout-latency",
		isPinned: true,
	}),
	projectName: BILLING_PROJECT.name,
	projectIconUrl: null,
};

function storySession(
	id: string,
	name: string,
	overrides: Partial<DashboardSidebarWorkspace> = {},
): DashboardSidebarWorkspace {
	return storyWorkspace({
		id,
		name,
		projectId: null,
		type: "session",
		branch: "",
		repoUrl: null,
		branchExistsOnRemote: false,
		...overrides,
	});
}

export const SESSIONS: DashboardSidebarWorkspace[] = [
	storySession("session-incident-notes", "Summarize the Tuesday incident"),
	storySession(
		"session-pricing-research",
		"Compare usage-based pricing models",
	),
];

export const SESSION_CHILDREN: DashboardSidebarProjectChild[] =
	SESSIONS.map(workspaceChild);

export const SESSION_CHILDREN_WITH_FOLDER: DashboardSidebarProjectChild[] = [
	workspaceChild(SESSIONS[0]),
	{
		type: "section",
		section: storySection({
			id: "section-research",
			projectId: "sessions",
			name: "Research",
			color: "#a855f7",
			workspaces: [
				SESSIONS[1],
				storySession("session-churn-interviews", "Notes from churn interviews"),
			],
		}),
	},
];

export const PROJECT_GROUPS: SidebarProjectGroup[] = [
	{ id: "group-client-work", name: "Client work", isCollapsed: false },
	{ id: "group-internal-tools", name: "Internal tools", isCollapsed: true },
	{ id: "group-archive", name: "Archive", isCollapsed: false },
];

export const GROUPED_PROJECTS: DashboardSidebarProject[] = [
	{ ...DOCS_PROJECT, groupId: "group-client-work" },
	{ ...MOBILE_PROJECT, groupId: "group-internal-tools" },
	BILLING_PROJECT,
];

export const HIDDEN_PROJECTS: DashboardSidebarHiddenProject[] = [
	{ id: "project-legacy-api", name: "Legacy API", iconUrl: null, color: null },
	{
		id: "project-marketing-site",
		name: "Marketing site",
		iconUrl: null,
		color: "#f97316",
	},
];
