import type {
	AgentMessage,
	ApprovalRequest,
	Plan,
	ToolCall,
} from "@superset/chat/protocol";
import type { ChatRow } from "../../utils/chatRows";

export const STARTED_AT_MS = 1_780_412_400_000;

export function toolCall(
	id: string,
	overrides: Partial<ToolCall> & Pick<ToolCall, "title" | "toolKind">,
): ToolCall {
	return {
		id,
		kind: "tool_call",
		toolName: overrides.toolKind,
		status: "completed",
		content: [],
		startedAtMs: STARTED_AT_MS,
		completedAtMs: STARTED_AT_MS + 1_200,
		...overrides,
	};
}

export const READ_ROUTER = toolCall("tool-read-router", {
	title: "Read packages/trpc/src/router/workspace/workspace.ts",
	toolKind: "read",
	content: [
		{
			type: "text",
			text: "export const workspaceRouter = createTRPCRouter({\n\tlist: personProcedure.query(async ({ ctx }) => {\n\t\treturn listWorkspaces(ctx.principal.userId);\n\t}),\n});",
		},
	],
});

export const SEARCH_CALLERS = toolCall("tool-search-callers", {
	title: "Search for archiveWorkspace in apps/",
	toolKind: "search",
	content: [
		{
			type: "text",
			text: "apps/desktop/src/renderer/hooks/useArchiveWorkspace.ts:14\napps/mobile/hooks/useCloudWorkspaceActions/useCloudWorkspaceActions.ts:52",
		},
	],
});

export const EDIT_ROUTER = toolCall("tool-edit-router", {
	title: "Edit packages/trpc/src/router/workspace/workspace.ts",
	toolKind: "edit",
	content: [
		{
			type: "diff",
			path: "packages/trpc/src/router/workspace/workspace.ts",
			oldText: "\t\treturn listWorkspaces(ctx.principal.userId);",
			newText:
				"\t\treturn listWorkspaces(ctx.principal.userId, { archived: false });",
		},
	],
});

export const RUN_TESTS_RUNNING = toolCall("tool-run-tests", {
	title: "bun test packages/trpc",
	toolKind: "execute",
	status: "running",
	completedAtMs: undefined,
	content: [
		{
			type: "terminal",
			command: "bun test packages/trpc",
			output:
				"bun test v1.3.4\n\npackages/trpc/src/router/workspace/workspace.test.ts:",
		},
	],
});

export const TYPECHECK_FAILED = toolCall("tool-typecheck", {
	title: "bun run typecheck",
	toolKind: "execute",
	status: "failed",
	content: [
		{
			type: "terminal",
			command: "bun run typecheck",
			output:
				"apps/mobile/hooks/useCloudWorkspaceActions/useCloudWorkspaceActions.ts(58,7): error TS2345: Argument of type 'string | null' is not assignable to parameter of type 'string'.",
			exitCode: 2,
		},
	],
});

export const REVIEW_SUBAGENT = toolCall("tool-review-subagent", {
	title: "Review the migration",
	toolKind: "other",
	toolName: "Task",
	subagent: true,
	status: "running",
	completedAtMs: undefined,
});

export const AGENT_REPLY: AgentMessage = {
	id: "msg-reply",
	kind: "agent_message",
	startedAtMs: STARTED_AT_MS + 4_000,
	completedAtMs: STARTED_AT_MS + 9_000,
	text: "The list now skips archived workspaces. I changed one call in `workspace.ts` and the tests pass.",
};

export const MIGRATION_APPROVAL: ApprovalRequest = {
	id: "approval-migrate",
	kind: "approval_request",
	startedAtMs: STARTED_AT_MS + 2_000,
	targetItemId: "tool-migrate",
	title: "Run bun run db:migrate",
	detail: [
		{
			type: "terminal",
			command: "bun run --cwd packages/db db:migrate",
			output: "",
		},
	],
	status: "pending",
};

export const RELEASE_PLAN: Plan = {
	id: "plan-release",
	kind: "plan",
	startedAtMs: STARTED_AT_MS,
	entries: [
		{ text: "Read the workspace router", status: "completed" },
		{ text: "Skip archived rows in the list query", status: "completed" },
		{ text: "Run the tRPC tests", status: "in_progress" },
		{ text: "Open a pull request", status: "pending" },
	],
};

export function itemRow(
	item: Extract<ChatRow, { kind: "item" }>["item"],
): ChatRow {
	return { kind: "item", key: item.id, item };
}
