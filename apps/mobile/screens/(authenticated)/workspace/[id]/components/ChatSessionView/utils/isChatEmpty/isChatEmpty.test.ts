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

test("a chat that is loading, launching, starting or not startable is not empty", () => {
	const notEmpty: Partial<ChatEmptyInput>[] = [
		{ loaded: false },
		{ history: "retrying" },
		{ history: "failed" },
		{ rowCount: 1 },
		{ launching: true },
		{ queuedCount: 1 },
		{ sessionStatus: "dead" },
		{ sessionStatus: "starting" },
		{ sessionStatus: undefined },
	];
	for (const change of notEmpty) {
		expect(isChatEmpty({ ...empty, ...change })).toBe(false);
	}
});
