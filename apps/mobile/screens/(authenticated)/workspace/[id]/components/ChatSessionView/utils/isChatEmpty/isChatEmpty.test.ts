import { expect, test } from "bun:test";
import { type ChatEmptyInput, isChatEmpty } from "./isChatEmpty";

const empty: ChatEmptyInput = {
	loaded: true,
	history: "loaded",
	rowCount: 0,
	launching: false,
	queuedCount: 0,
	sessionStatus: "idle",
};

test("a loaded live chat with no messages is empty", () => {
	expect(isChatEmpty(empty)).toBe(true);
});

test("a chat that is loading, launching or not startable is not empty", () => {
	const notEmpty: Partial<ChatEmptyInput>[] = [
		{ loaded: false },
		{ history: "retrying" },
		{ history: "failed" },
		{ rowCount: 1 },
		{ launching: true },
		{ queuedCount: 1 },
		{ sessionStatus: "dead" },
		{ sessionStatus: undefined },
	];
	for (const change of notEmpty) {
		expect(isChatEmpty({ ...empty, ...change })).toBe(false);
	}
});

test("a chat just made from New session is empty before it has loaded or started", () => {
	expect(
		isChatEmpty({
			...empty,
			loaded: false,
			launching: true,
			sessionStatus: undefined,
			fresh: true,
		}),
	).toBe(true);
	expect(
		isChatEmpty({ ...empty, loaded: false, fresh: true, rowCount: 1 }),
	).toBe(false);
});

test("a fresh chat with a queued prompt or a failed history is not empty", () => {
	expect(isChatEmpty({ ...empty, fresh: true, queuedCount: 1 })).toBe(false);
	expect(isChatEmpty({ ...empty, fresh: true, history: "failed" })).toBe(false);
});
