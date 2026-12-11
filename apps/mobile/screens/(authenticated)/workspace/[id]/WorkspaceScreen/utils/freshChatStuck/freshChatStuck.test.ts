import { expect, test } from "bun:test";
import { freshChatStuck } from "./freshChatStuck";

test("a new chat the list has not shown gets a notice once the list fails or the box is unreachable", () => {
	const waiting = { listFailed: false, unreachable: false };
	expect(freshChatStuck(waiting)).toBe(false);
	expect(freshChatStuck({ ...waiting, listFailed: true })).toBe(true);
	expect(freshChatStuck({ ...waiting, unreachable: true })).toBe(true);
});
