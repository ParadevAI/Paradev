import { expect, test } from "bun:test";
import { dictationSendTarget } from "./dictationSendTarget";

const chat = {
	draftKey: "chat",
	loaded: true,
	held: false,
	steer: true,
	runningTurnId: "first",
	approvals: [],
};

test("a recording cannot steer the next turn or switch to queue", () => {
	const target = dictationSendTarget(chat);
	expect(dictationSendTarget({ ...chat, runningTurnId: "next" })).not.toBe(
		target,
	);
	expect(dictationSendTarget({ ...chat, steer: false })).not.toBe(target);
});

test("only a main chat request can turn a prompt into an answer", () => {
	const target = dictationSendTarget(chat);
	expect(
		dictationSendTarget({ ...chat, approvals: [{ id: "question" }] }),
	).not.toBe(target);
	expect(
		dictationSendTarget({
			...chat,
			approvals: [{ id: "question", parentItemId: "child" }],
		}),
	).toBe(target);
});
