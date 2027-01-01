import { expect, test } from "bun:test";
import type { Decision } from "../../protocol/items";
import { approvalOutcome } from "./approvalOutcome";

const YES = { optionId: "yes", label: "Yes", kind: "allow_once" } as const;
const link = { url: "https://example.com/connect" };
const form = { message: "Which database?", fields: [] };
const answered = (decision?: Decision) => ({
	status: "answered" as const,
	decision,
});

test("a link that was not refused reads as opened, however the yes was sent", () => {
	const kind = (decision?: Decision) =>
		approvalOutcome({ ...answered(decision), link, options: [YES] }).kind;
	expect(kind({ type: "accept" })).toBe("opened");
	expect(kind({ type: "accept_for_session" })).toBe("opened");
	expect(kind({ type: "option", optionId: "yes" })).toBe("opened");
	expect(kind()).toBe("opened");
	expect(kind({ type: "decline" })).toBe("declined");
	expect(kind({ type: "cancel" })).toBe("canceled");
});

test("a picked option keeps the agent's label, or its id when the label is gone", () => {
	const decision = { type: "option", optionId: "yes" } as const;
	expect(approvalOutcome({ ...answered(decision), options: [YES] })).toEqual({
		kind: "option",
		label: "Yes",
	});
	expect(approvalOutcome(answered(decision))).toEqual({
		kind: "option",
		label: "yes",
	});
});

test("says what was allowed, denied or left unsaid", () => {
	const kind = (decision?: Decision) =>
		approvalOutcome(answered(decision)).kind;
	expect(kind({ type: "accept" })).toBe("allowed");
	expect(kind({ type: "accept_for_session" })).toBe("allowed_for_session");
	expect(kind({ type: "decline" })).toBe("denied");
	expect(kind({ type: "cancel" })).toBe("canceled");
	expect(kind()).toBe("answered");
});

test("a question without answers was skipped", () => {
	expect(approvalOutcome({ ...answered({ type: "cancel" }), form }).kind).toBe(
		"skipped",
	);
	expect(
		approvalOutcome({ ...answered({ type: "form", values: {} }), form }).kind,
	).toBe("answered");
});

test("a request the agent stopped waiting for expired", () => {
	expect(approvalOutcome({ status: "stale", link }).kind).toBe("expired");
});
