import type { ApprovalRequest, ToolCall } from "@superset/chat/protocol";

export const LONG_TITLE =
	"Write the release notes for every package that changed since the last tag, then update the changelog of each one and open a pull request that lists all of them in the description";

export const UNBROKEN_PATH =
	"/Users/someone/projects/monorepo/packages/very-long-package-name/src/components/DeeplyNestedFolder/AnotherNestedFolder/SomeComponentWithAVeryLongName/SomeComponentWithAVeryLongName.stories.tsx";

export const LONG_COMMAND = [
	"git fetch origin main",
	"git rebase origin/main",
	"bun install --frozen-lockfile",
	"bun run typecheck --filter=@superset/desktop",
	"bun run lint --filter=@superset/desktop",
	"bun test apps/desktop/src/renderer",
	"bun run --cwd apps/storybook test:stories",
	"bun run --cwd apps/desktop build",
	"git log --oneline origin/main..HEAD",
	"git push --force-with-lease origin HEAD",
	"echo 'release branch is ready for review'",
].join(" && ");

export const approval = (
	overrides: Partial<ApprovalRequest> = {},
): ApprovalRequest => ({
	id: "approval-1",
	kind: "approval_request",
	startedAtMs: 1_765_000_000_000,
	targetItemId: "tool-1",
	title: "Edit apps/web/src/app/page.tsx",
	status: "pending",
	...overrides,
});

export const shellCall = (command: string): ToolCall => ({
	rawInput: { command },
	id: "tool-1",
	kind: "tool_call",
	startedAtMs: 1_765_000_000_000,
	title: command,
	toolKind: "execute",
	toolName: "Bash",
	status: "running",
	content: [],
});

export const editCall = (): ToolCall => ({
	id: "tool-1",
	kind: "tool_call",
	startedAtMs: 1_765_000_000_000,
	title: "Write slugify.ts",
	toolKind: "edit",
	toolName: "Write",
	status: "running",
	content: [
		{
			type: "diff",
			path: "/work/slugify.ts",
			oldText: null,
			newText: "export const slugify = (input: string) => input.trim();\n",
		},
	],
});

export const ACP_OPTIONS: NonNullable<ApprovalRequest["options"]> = [
	{ optionId: "reject", label: "Reject", kind: "reject_once" },
	{ optionId: "always", label: "Always allow", kind: "allow_always" },
	{ optionId: "once", label: "Allow once", kind: "allow_once" },
];

export const RISKY_COMMAND = `${LONG_COMMAND} && rm -rf $W/$d/node_modules && git status`;
