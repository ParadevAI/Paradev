import { expect, test } from "bun:test";
import { approvalChoices } from "./approvalChoices";

const YES = { optionId: "yes", label: "Yes", kind: "allow_once" } as const;
const ALWAYS = {
	optionId: "always",
	label: "Yes, and don't ask again",
	kind: "allow_always",
} as const;
const NO = { optionId: "no", label: "No", kind: "reject_once" } as const;

const summary = (choices: ReturnType<typeof approvalChoices>) =>
	choices.map(({ option, primary }) => [option.optionId, primary]);

test("puts the refusal first and marks only the one-time grant", () => {
	expect(
		summary(approvalChoices([ALWAYS, YES, NO], { command: false })),
	).toEqual([
		["no", false],
		["always", false],
		["yes", true],
	]);
});

test("marks nothing when no option is a one-time grant", () => {
	const choices = approvalChoices(
		[
			{ optionId: "accept", label: "Approve" },
			{ optionId: "acceptForSession", label: "Approve for this session" },
			{ optionId: "decline", label: "Decline" },
		],
		{ command: false },
	);
	expect(choices.some(({ primary }) => primary)).toBe(false);
});

test("rewords a bare yes or no for a command only", () => {
	const wording = (command: boolean) =>
		approvalChoices([YES, ALWAYS, NO], { command }).map(
			(choice) => choice.wording,
		);
	expect(wording(true)).toEqual(["deny", "run_once", undefined]);
	expect(wording(false)).toEqual([undefined, undefined, undefined]);
});
