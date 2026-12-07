import type { ApprovalRequest, ToolCall } from "@superset/chat/protocol";

export const LONG_TITLE =
	"Write the release notes for every package that changed since the last tag, then update the changelog of each one and open a pull request that lists all of them in the description";

export const UNBROKEN_PATH =
	"/Users/someone/projects/monorepo/packages/very-long-package-name/src/components/DeeplyNestedFolder/AnotherNestedFolder/SomeComponentWithAVeryLongName/SomeComponentWithAVeryLongName.stories.tsx";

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

export const shellCall: ToolCall = {
	id: "tool-1",
	kind: "tool_call",
	startedAtMs: 1_765_000_000_000,
	title: "bun run test",
	toolKind: "execute",
	toolName: "Bash",
	status: "running",
	content: [],
};

export const ACP_OPTIONS: NonNullable<ApprovalRequest["options"]> = [
	{ optionId: "reject", label: "Reject", kind: "reject_once" },
	{ optionId: "always", label: "Always allow", kind: "allow_always" },
	{ optionId: "once", label: "Allow once", kind: "allow_once" },
];
