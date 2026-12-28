import { toPullRequestDetail } from "renderer/routes/_authenticated/_dashboard/pull-requests/utils/toPullRequestDetail";
import { cloudPullRequestRead } from "renderer/routes/_authenticated/_dashboard/pull-requests/utils/toPullRequestDetail/fixtures";
import {
	projectId,
	pullRequest,
	root,
	status,
	workspaceId,
} from "../storybook/fixtures";

export const workspace = {
	id: workspaceId,
	projectId,
	hostId: "offline",
	organizationId: "story-organization",
	branch: status.currentBranch.name,
	name: "Command menu",
	type: "worktree" as const,
	createdByUserId: null,
	taskId: null,
	createdAt: new Date("2026-12-04T15:00:00Z"),
	updatedAt: new Date("2026-12-04T16:30:00Z"),
};

export const pages = [
	{
		title: "Keyboard shortcuts",
		thumbnailUrl: "/fixtures/thumb-notes.jpg",
		body: "| Key | Action |\n| --- | --- |\n| ⌘ K | Open the command menu |\n| ↑ ↓ | Move between results |\n| Enter | Run the command |\n| Escape | Close the menu |",
	},
	{
		title: "Command palette design",
		thumbnailUrl: "/fixtures/thumb-trace.jpg",
		body: "Show recent commands before the first keystroke. Filter by name as the user types.\n\n## Keyboard navigation\n\nKeep focus in the search field while the highlighted result changes.",
	},
	{
		title: "Release checklist",
		thumbnailUrl: null,
		body: "- Verify keyboard navigation\n- Check the macOS and Windows shortcuts\n- Publish the updated guide",
	},
].map(({ title, thumbnailUrl, body }, i) => ({
	id: `page-${i}`,
	slug: title.toLowerCase().replaceAll(" ", "-"),
	title,
	visibility: i === 1 ? "just_me" : "organization",
	thumbnailUrl,
	body,
	updatedAt: workspace.updatedAt,
}));

export const cloudAnswers = {
	"page.listPaginated": (input: unknown) => {
		const { workspaceId, search } = input as {
			workspaceId?: string;
			search?: string;
		};
		return {
			items: (workspaceId ? pages.slice(0, 2) : pages).filter((p) =>
				p.title.toLowerCase().includes(search?.toLowerCase() ?? ""),
			),
			nextCursor: null,
		};
	},
};

const files: Record<string, string> = {
	".gitignore": "node_modules/\ndist/\n.env.local\n",
	"bun.lock": '{\n  "lockfileVersion": 1,\n  "packages": {}\n}\n',
	"package.json":
		'{\n  "name": "atlas",\n  "scripts": { "dev": "bun run src/App.tsx" }\n}\n',
	"README.md":
		"# Atlas\n\nPress **⌘ K** to search commands.\n\n## Development\n\nRun `bun run dev` to start Atlas.\n",
	"tsconfig.json":
		'{\n  "compilerOptions": { "strict": true, "jsx": "react-jsx" }\n}\n',
	"docs/shortcuts.md": pages[0].body,
	"src/App.tsx":
		'import { CommandMenu } from "./components/CommandMenu";\n\nexport function App() {\n  return <CommandMenu />;\n}\n',
	"src/components/CommandMenu.tsx":
		'export function CommandMenu() {\n  return <input placeholder="Search commands" />;\n}\n',
	"src/components/SearchResults.tsx":
		"export function SearchResults({ items }: { items: string[] }) {\n  return <ul>{items.map(item => <li key={item}>{item}</li>)}</ul>;\n}\n",
	"src/search.test.ts":
		'import { expect, test } from "bun:test";\nimport { matches } from "./search";\n\ntest("ignores case", () => {\n  expect(matches("Open file", "open")).toBe(true);\n});\n',
	"src/search.ts":
		"export function matches(name: string, query: string) {\n  return name.toLowerCase().includes(query.toLowerCase());\n}\n",
};
const committed = [
	{
		path: "src/components/CommandMenu.tsx",
		status: "modified",
		additions: 1,
		deletions: 1,
	},
];
export const prPatch = {
	patch: `diff --git a/src/components/CommandMenu.tsx b/src/components/CommandMenu.tsx
index 721bbe2..6d640de 100644
--- a/src/components/CommandMenu.tsx
+++ b/src/components/CommandMenu.tsx
@@ -1,3 +1,3 @@
 export function CommandMenu() {
-  return <input />;
+  return <input placeholder="Search commands" />;
 }
`,
};
export const paneAnswers = {
	"project.get": () => ({
		id: projectId,
		repoOwner: pullRequest.repoOwner,
		repoName: pullRequest.repoName,
	}),
	"pullRequests.historyByWorkspaces": () => ({
		workspaces: [
			{
				workspaceId,
				pullRequests: [
					{ ...pullRequest, linkedAt: workspace.updatedAt.getTime() },
				],
			},
		],
	}),
	"mobile.status": () => ({ backend: null }),
	"filesystem.readFile": (input: unknown) => {
		const { absolutePath } = input as { absolutePath: string };
		const content = files[absolutePath.slice(root.length + 1)];
		if (content === undefined) throw new Error("File not found");
		return {
			kind: "text",
			content,
			revision: "1",
			byteLength: new TextEncoder().encode(content).length,
			exceededLimit: false,
		};
	},
	"git.getStatus": () => ({
		...status,
		unstaged: [
			{ path: "src/search.ts", status: "modified", additions: 1, deletions: 1 },
		],
		staged: [],
		againstBase: committed,
	}),
	"git.getCommitFiles": () => ({ files: committed }),
	"git.getDiffPatch": (input: unknown) => {
		if ((input as { category: string }).category !== "unstaged") return prPatch;
		return {
			patch: `diff --git a/src/search.ts b/src/search.ts
index 79ad771..e548b21 100644
--- a/src/search.ts
+++ b/src/search.ts
@@ -1,3 +1,3 @@
 export function matches(name: string, query: string) {
-  return name.includes(query);
+  return name.toLowerCase().includes(query.toLowerCase());
 }
`,
		};
	},
};

export const prRef = {
	repoFullName: `${pullRequest.repoOwner}/${pullRequest.repoName}`,
	number: pullRequest.number,
};
const read = cloudPullRequestRead({
	number: prRef.number,
	url: pullRequest.url,
	title: pullRequest.title,
	body: "Search commands by name and navigate the results with the arrow keys.",
	additions: 1,
	deletions: 1,
	changedFiles: 1,
});
export const detail = toPullRequestDetail(
	{
		...read,
		checks: pullRequest.checks.map((check) => ({
			...check,
			isRequired: false,
		})),
		mergeability: {
			...read.mergeability,
			reviewDecision: "CHANGES_REQUESTED",
			unresolvedThreads: 1,
		},
		activity: {
			author: null,
			headBranch: workspace.branch,
			headRepoFullName: prRef.repoFullName,
			createdAt: workspace.createdAt.toISOString(),
			updatedAt: workspace.updatedAt.toISOString(),
			closedAt: null,
			labels: [],
			comments: [],
			commits: [],
		},
	},
	prRef.repoFullName,
);
