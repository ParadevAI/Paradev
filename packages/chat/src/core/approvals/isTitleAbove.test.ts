import { expect, test } from "bun:test";
import type { ApprovalRequest, ToolCall } from "../../protocol/items";
import { isTitleAbove } from "./isTitleAbove";

const call: ToolCall = {
	id: "tool-1",
	kind: "tool_call",
	startedAtMs: 1,
	title: "git push",
	toolKind: "execute",
	toolName: "Bash",
	status: "completed",
	content: [],
};
const approval: ApprovalRequest = {
	id: "approval-1",
	kind: "approval_request",
	startedAtMs: 1,
	targetItemId: "tool-1",
	title: "git push",
	status: "answered",
};

test("the tool call above already shows the title only when it is the same", () => {
	expect(isTitleAbove(approval, call)).toBe(true);
	expect(
		isTitleAbove({ ...approval, title: "Push so the preview deploys?" }, call),
	).toBe(false);
});

test("another tool call above does not stand for the title", () => {
	expect(isTitleAbove(approval, { ...call, id: "tool-2" })).toBe(false);
});

test("an approval with no target and no row above keeps its title", () => {
	const untargeted = { id: "approval:1", kind: "approval_request" };
	expect(isTitleAbove(untargeted, undefined)).toBe(false);
});
