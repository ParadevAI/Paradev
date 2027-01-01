import { expect, test } from "bun:test";
import { afterFailedCreate, attemptCloudCreate } from "./attemptCloudCreate";

const ids = { id: "w", sessionId: "s", terminalId: "t" };
const reuse = {
	id: "w",
	launch: { sessionId: "s", terminalId: "t", prompt: "first" },
};

test.each([
	["a create that answers", undefined, false, undefined, "created", null],
	["a lost answer, recorded as sent", reuse, true, "edited", "created", null],
	[
		"a lost answer, recorded before the edit",
		reuse,
		true,
		"first",
		"edited",
		"first",
	],
	["a lost answer, recorded with no prompt", reuse, true, null, "edited", ""],
	["a lost answer, not recorded", reuse, true, undefined, "failed", null],
	[
		"a first create whose answer was lost",
		undefined,
		true,
		"other",
		"created",
		null,
	],
] as const)("%s", async (_, reused, fails, recorded, outcome, launchPrompt) => {
	const sent: unknown[] = [];
	const result = await attemptCloudCreate({
		prompt: "edited",
		reuse: reused,
		newId: () => (reused ? "fresh" : "w"),
		open: (opened) => opened,
		create: async (sentIds) => {
			sent.push(sentIds);
			if (fails) throw new Error("lost");
		},
		recordedPrompt: async () => recorded,
	});
	const sentIds = reused ? ids : { id: "w", sessionId: "w", terminalId: "w" };
	expect([result.outcome, sent, result.opened]).toEqual([
		outcome,
		[sentIds],
		sentIds,
	]);
	expect("launch" in result ? result.launch.prompt : null).toBe(launchPrompt);
});

test("a failed create stays, or leaves and returns a resend's text to Home", () => {
	const route = (here: boolean, refused: boolean, resent: boolean) =>
		Object.entries(afterFailedCreate({ here, chat: true, refused, resent }))
			.flatMap(([step, on]) => (on ? [step] : []))
			.join("+");
	expect(route(true, false, false)).toBe("stay");
	expect(route(true, true, false)).toBe("leave");
	expect(route(true, true, true)).toBe("leave+textToHome");
	expect(route(false, false, true)).toBe("textToHome");
});

test("a prompt the app wrote never reaches Home's composer", () => {
	const failed = { here: false, chat: true, refused: false, resent: true };
	expect(afterFailedCreate(failed).textToHome).toBe(true);
	expect(afterFailedCreate({ ...failed, isAppPrompt: true }).textToHome).toBe(
		false,
	);
});
