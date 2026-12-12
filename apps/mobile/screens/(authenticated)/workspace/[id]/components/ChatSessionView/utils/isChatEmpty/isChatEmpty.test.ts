import { expect, test } from "bun:test";
import { type ChatEmptyInput, isChatEmpty } from "./isChatEmpty";

const fresh: ChatEmptyInput = {
	history: "loaded",
	rowCount: 0,
	queuedCount: 0,
	fresh: true,
};

test("a chat just made from New session with no messages is empty", () => {
	expect(isChatEmpty(fresh)).toBe(true);
});

test("an opened chat with no messages stays blank", () => {
	expect(isChatEmpty({ ...fresh, fresh: false })).toBe(false);
});

test("a fresh chat with a message is not empty", () => {
	expect(isChatEmpty({ ...fresh, rowCount: 1 })).toBe(false);
});

test("a fresh chat with a queued prompt is not empty", () => {
	expect(isChatEmpty({ ...fresh, queuedCount: 1 })).toBe(false);
});

test("a fresh chat whose history failed is not empty", () => {
	expect(isChatEmpty({ ...fresh, history: "failed" })).toBe(false);
});
