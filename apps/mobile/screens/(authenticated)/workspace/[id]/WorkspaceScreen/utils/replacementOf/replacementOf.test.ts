import { expect, test } from "bun:test";
import { replacementOf } from "./replacementOf";

test("a chat that was replaced opens its replacement", () => {
	expect(replacementOf({ b: "a" }, "a")).toBe("b");
});

test("a chat replaced twice opens the newest replacement from any earlier id", () => {
	const storedChatOf = { b: "a", c: "a" };
	expect(replacementOf(storedChatOf, "a")).toBe("c");
	expect(replacementOf(storedChatOf, "b")).toBe("c");
	expect(replacementOf(storedChatOf, "c")).toBeNull();
});

test("a chat resumed in place, or never resumed, has no replacement", () => {
	expect(replacementOf({ a: "a" }, "a")).toBeNull();
	expect(replacementOf({}, "a")).toBeNull();
});
