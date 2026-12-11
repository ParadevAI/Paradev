import { expect, test } from "bun:test";
import { chatToCheck } from "./chatToCheck";

const due = { reachable: true, checking: true, sessionId: "c1" };

test("an unanswered chat is checked once the box answers", () => {
	expect(chatToCheck(due)).toBe("c1");
});

test("nothing is checked while the box cannot answer", () => {
	expect(chatToCheck({ ...due, reachable: false })).toBeNull();
});

test("a chat that needs no check is not checked", () => {
	expect(chatToCheck({ ...due, checking: false })).toBeNull();
});
