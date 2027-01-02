import { expect, test } from "bun:test";
import type { ApprovalRequest, ToolCall } from "../../protocol/items";
import {
	approvalCommand,
	approvalDetail,
	approvalDetailKind,
	detailBesideCommand,
	titleBesideCommand,
} from "./approvalCommand";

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

test("drops the title only when the command or the reason repeats it", () => {
	const titled = (title: string, reason?: string) =>
		titleBesideCommand({ ...approval, title, reason }, "git push");
	expect(titled("git push\n")).toBeUndefined();
	expect(
		titled("Writes to the remote", "Writes to the remote"),
	).toBeUndefined();
	expect(titled("Push the branch?")).toBe("Push the branch?");
});

test("drops the bare command from the detail and keeps what it printed", () => {
	const bare = { type: "terminal", command: "git push", output: "" } as const;
	const failed = { ...bare, exitCode: 0 };
	const note = { type: "text", text: "Pushes to origin" } as const;
	expect(
		detailBesideCommand(
			{ ...approval, detail: [bare, failed, note] },
			"git push",
		),
	).toEqual([failed, note]);
});

test("shows the diff of the call when the request has no detail of its own", () => {
	const diff = {
		type: "diff" as const,
		path: "config.json",
		oldText: "1",
		newText: "3",
	};
	const edit: ToolCall = {
		...shell,
		toolKind: "edit",
		content: [{ type: "text", text: "Updated" }, diff],
	};
	const own = [{ type: "text" as const, text: "Raise the retries" }];
	expect(approvalDetail(approval, edit)).toEqual([diff]);
	expect(approvalDetail({ ...approval, detail: [] }, edit)).toEqual([diff]);
	expect(approvalDetail({ ...approval, detail: own }, edit)).toEqual(own);
	expect(approvalDetail(approval, undefined)).toBeUndefined();
});

test("calls a detail with a diff changes, and any other detail details", () => {
	const note = { type: "text", text: "Raise the retries" } as const;
	const diff = {
		type: "diff",
		path: "config.json",
		oldText: "1",
		newText: "3",
	} as const;
	expect(approvalDetailKind([note, diff])).toBe("changes");
	expect(approvalDetailKind([note])).toBe("details");
	expect(approvalDetailKind([])).toBeUndefined();
	expect(approvalDetailKind(undefined)).toBeUndefined();
});
