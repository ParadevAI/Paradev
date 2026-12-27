import type { AppRouter } from "@superset/host-service";
import type { PullRequestThreads } from "@superset/shared/pull-request-github";
import type { inferRouterOutputs } from "@trpc/server";
import type { StoryAnswers } from "renderer/lib/storybook/answeringLink";

type Git = inferRouterOutputs<AppRouter>["git"];

export const workspaceId = "4a3556a6-6a7c-4916-911d-55e7b25f8392";
export const projectId = "a793bd39-d145-4c62-868c-2fbb33c306d6";
export const root = "/workspaces/atlas";
const directories: Record<string, string[]> = {
	[root]: [
		"docs/",
		"node_modules/",
		"src/",
		".gitignore",
		"bun.lock",
		"package.json",
		"README.md",
		"tsconfig.json",
	],
	[`${root}/docs`]: ["shortcuts.md"],
	[`${root}/src`]: ["components/", "App.tsx", "search.ts", "search.test.ts"],
	[`${root}/src/components`]: ["CommandMenu.tsx", "SearchResults.tsx"],
};

const commit = {
	hash: "f13e4179b9e57185471b2057f9b85e14109c4505",
	shortHash: "f13e417",
	message: "Add keyboard shortcuts to the command menu",
	author: "Evan Chen",
	authorEmail: "evan@example.com",
	date: "2026-12-04T15:30:00Z",
};
const main = {
	name: "main",
	isHead: false,
	upstream: "origin/main",
	aheadCount: 0,
	behindCount: 0,
	lastCommitHash: "ae9bd00",
	lastCommitDate: "2026-12-03T11:15:00Z",
};
const branch = {
	...main,
	name: "command-menu",
	isHead: true,
	upstream: "origin/command-menu",
	lastCommitHash: commit.hash,
	lastCommitDate: commit.date,
};
export const status: Git["getStatus"] = {
	currentBranch: branch,
	defaultBranch: main,
	ignoredPaths: ["node_modules"],
	unstaged: [
		{ path: "src/search.ts", status: "modified", additions: 12, deletions: 5 },
		{
			path: "src/search.test.ts",
			status: "untracked",
			additions: 36,
			deletions: 0,
		},
		{ path: "src/styles.css", status: "deleted", additions: 0, deletions: 14 },
	],
	staged: [
		{ path: "src/search.ts", status: "modified", additions: 8, deletions: 2 },
		{
			path: "src/components/SearchResults.tsx",
			oldPath: "src/components/Results.tsx",
			status: "renamed",
			additions: 5,
			deletions: 1,
		},
	],
	againstBase: [
		{
			path: "src/components/CommandMenu.tsx",
			status: "added",
			additions: 78,
			deletions: 0,
		},
		{ path: "src/App.tsx", status: "modified", additions: 13, deletions: 6 },
		{ path: "docs/shortcuts.md", status: "added", additions: 25, deletions: 0 },
	],
};

export const pullRequest = {
	number: 482,
	url: "https://github.com/example/atlas/pull/482",
	title: "Add keyboard navigation and search to the command menu",
	repoOwner: "example",
	repoName: "atlas",
	body: null,
	headRefName: branch.name,
	updatedAt: "2026-12-04T16:12:00Z",
	state: "open",
	isDraft: false,
	reviewDecision: "changes_requested",
	mergeable: "unknown",
	checks: [
		{
			name: "Typecheck",
			status: "completed",
			conclusion: "success",
			detailsUrl: null,
			startedAt: "2026-12-04T15:31:00Z",
			completedAt: "2026-12-04T15:31:42Z",
		},
		{
			name: "Keyboard navigation",
			status: "completed",
			conclusion: "failure",
			detailsUrl: null,
			startedAt: "2026-12-04T15:31:00Z",
			completedAt: "2026-12-04T15:33:10Z",
		},
		{
			name: "Preview deployment",
			status: "in_progress",
			conclusion: null,
			detailsUrl: null,
			startedAt: "2026-12-04T15:33:00Z",
			completedAt: null,
		},
		{
			name: "Release",
			status: "completed",
			conclusion: "skipped",
			detailsUrl: null,
			startedAt: null,
			completedAt: null,
		},
	],
} satisfies Git["getPullRequest"];

const reviewer = {
	login: "mira",
	avatarUrl: `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="#255d86"/><text x="16" y="22" text-anchor="middle" font-size="18" fill="white">M</text></svg>')}`,
};
export const threads: PullRequestThreads = {
	fetchFailed: false,
	reviewThreads: [
		{
			id: "thread-1",
			isResolved: false,
			isOutdated: false,
			path: "src/components/CommandMenu.tsx",
			line: 42,
			diffSide: "RIGHT",
			comments: [
				{
					id: "comment-1",
					databaseId: 101,
					author: reviewer,
					body: "Can we return focus to the trigger when Escape closes the menu?",
					createdAt: "2026-12-04T16:12:00Z",
				},
			],
		},
		{
			id: "thread-2",
			isResolved: true,
			isOutdated: true,
			path: "src/App.tsx",
			line: 19,
			diffSide: "LEFT",
			comments: [
				{
					id: "comment-2",
					databaseId: 102,
					author: reviewer,
					body: "Use the shared shortcut handler here.",
					createdAt: "2026-12-04T15:50:00Z",
				},
			],
		},
	],
	conversationComments: [
		{
			id: 103,
			user: { login: "evan", avatarUrl: "" },
			body: "The shortcuts are documented in the new guide.",
			createdAt: "2026-12-04T16:30:00Z",
			htmlUrl: `${pullRequest.url}#issuecomment-103`,
		},
	],
};

export const answers: StoryAnswers = {
	"workspace.get": () => ({ id: workspaceId, worktreePath: root }),
	"filesystem.listDirectory": (input) => {
		const { absolutePath } = input as { absolutePath: string };
		return {
			entries: (directories[absolutePath] ?? []).map((name) => ({
				absolutePath: `${absolutePath}/${name.replace(/\/$/, "")}`,
				kind: name.endsWith("/") ? "directory" : "file",
			})),
		};
	},
	"git.getStatus": () => status,
	"git.getBaseBranch": () => ({ baseBranch: null }),
	"git.listBranches": () => ({ branches: [branch, main] }),
	"git.listCommits": () => ({ commits: [commit] }),
	"git.getCommitFiles": () => ({ files: status.againstBase }),
	"git.getPullRequest": () => pullRequest,
};
