import { expect, test } from "bun:test";
import type { ApprovalRequest, ToolCall } from "@superset/chat/protocol";
import { approvalCommand } from "./approvalCommand";

const approval: ApprovalRequest = {
	id: "approval-1",
	kind: "approval_request",
	startedAtMs: 1,
	targetItemId: "tool-1",
	title: "Push the branch?",
	status: "pending",
};
const shell: ToolCall = {
	id: "tool-1",
	kind: "tool_call",
	startedAtMs: 1,
	title: "Bash",
	toolKind: "execute",
	toolName: "Bash",
	status: "running",
	content: [],
};

test("reads the command from the input of either harness", () => {
	expect(
		approvalCommand(approval, { ...shell, rawInput: { command: "git push" } }),
	).toBe("git push");
	expect(
		approvalCommand(approval, { ...shell, rawInput: { CommandLine: "ls" } }),
	).toBe("ls");
});

test("falls back to the approval detail while the call has no body", () => {
	expect(
		approvalCommand(
			{
				...approval,
				detail: [{ type: "terminal", command: "git push", output: "" }],
			},
			{ ...shell, bodyOmitted: true },
		),
	).toBe("git push");
});

test("has no command for a tool that is not a shell", () => {
	expect(
		approvalCommand(approval, {
			...shell,
			toolKind: "edit",
			rawInput: { command: "create" },
		}),
	).toBeUndefined();
});
