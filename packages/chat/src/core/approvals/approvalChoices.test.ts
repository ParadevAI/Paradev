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
	choices.map(({ key, primary }) => [key, primary]);

test("puts the refusal first and marks only the one-time grant", () => {
	const choices = approvalChoices(
		{ options: [ALWAYS, YES, NO] },
		{ command: false },
	);
	expect(summary(choices)).toEqual([
		["no", false],
		["always", false],
		["yes", true],
	]);
	expect(choices[0]?.decision).toEqual({ type: "option", optionId: "no" });
});

test("marks nothing when no option is a one-time grant", () => {
	const choices = approvalChoices(
		{
			options: [
				{ optionId: "accept", label: "Approve" },
				{ optionId: "acceptForSession", label: "Approve for this session" },
				{ optionId: "decline", label: "Decline" },
			],
		},
		{ command: false },
	);
	expect(choices.some(({ primary }) => primary)).toBe(false);
});

test("rewords a bare yes or no for a command only", () => {
	const wording = (command: boolean) =>
		approvalChoices({ options: [YES, ALWAYS, NO] }, { command }).map(
			(choice) => choice.wording,
		);
	expect(wording(true)).toEqual(["deny", "run_once", undefined]);
	expect(wording(false)).toEqual([undefined, undefined, undefined]);
});

test("offers deny, the session and once when the agent sends no options", () => {
	const offered = (command: boolean) =>
		approvalChoices({ options: [] }, { command }).map(
			({ decision, primary, wording }) => [decision.type, wording, primary],
		);
	expect(offered(true)).toEqual([
		["decline", "deny", false],
		["accept_for_session", "allow_for_session", false],
		["accept", "run_once", true],
	]);
	expect(offered(false).at(-1)).toEqual(["accept", "allow", true]);
});

test("a link is declined or opened, whatever options came with it", () => {
	const choices = approvalChoices(
		{ link: { url: "https://example.com/connect" }, options: [YES, NO] },
		{ command: false },
	);
	expect(
		choices.map(({ decision, wording }) => [decision.type, wording]),
	).toEqual([
		["decline", "decline"],
		["accept", "open_link"],
	]);
});

test("only a web address can be opened", () => {
	const openable = (url: string) =>
		approvalChoices({ link: { url } }, { command: false }).at(-1)?.disabled ===
		false;
	expect(openable("HTTPS://example.com")).toBe(true);
	expect(openable("file:///etc/hosts")).toBe(false);
	expect(openable("https:example.com")).toBe(false);
	expect(openable("https://")).toBe(false);
});
