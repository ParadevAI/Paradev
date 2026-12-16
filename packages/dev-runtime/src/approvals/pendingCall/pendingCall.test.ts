import { expect, test } from "bun:test";
import { answerPendingCall, askOwner } from "./pendingCall.ts";

const pending = askOwner(
	{
		toolCallId: "call-1",
		toolName: "delete_issue",
		app: "plugin-linear",
		args: { id: "ENG-7" },
	},
	new Date("2026-12-16T10:00:00Z"),
);

test("the session keeps the call and when it asked", () => {
	expect(pending.askedAt).toBe("2026-12-16T10:00:00.000Z");
});

test("an approved call runs once with the same args, and a second answer does nothing", () => {
	const first = answerPendingCall(pending, {
		toolCallId: "call-1",
		decision: "approve",
	});
	expect(first.outcome).toEqual({
		kind: "run",
		toolCallId: "call-1",
		toolName: "delete_issue",
		app: "plugin-linear",
		args: { id: "ENG-7" },
	});
	expect(first.pending).toBeNull();
	const second = answerPendingCall(first.pending, {
		toolCallId: "call-1",
		decision: "approve",
	});
	expect(second.outcome).toEqual({ kind: "none" });
});

test("a refused call never runs, and the model gets a refusal that names the tool", () => {
	const answered = answerPendingCall(pending, {
		toolCallId: "call-1",
		decision: "refuse",
	});
	expect(answered.outcome).toEqual({
		kind: "refuse",
		toolCallId: "call-1",
		text: "The owner refused the delete_issue call. It did not run. Do not call it again unless the owner asks.",
	});
	expect(answered.pending).toBeNull();
	const again = answerPendingCall(answered.pending, {
		toolCallId: "call-1",
		decision: "approve",
	});
	expect(again.outcome).toEqual({ kind: "none" });
});

test("an answer for another call leaves the pending call as it is", () => {
	const answered = answerPendingCall(pending, {
		toolCallId: "call-2",
		decision: "approve",
	});
	expect(answered).toEqual({ outcome: { kind: "none" }, pending });
});
