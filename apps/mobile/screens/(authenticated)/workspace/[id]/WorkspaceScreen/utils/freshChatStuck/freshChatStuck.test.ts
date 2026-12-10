import { expect, test } from "bun:test";
import { freshChatStuck } from "./freshChatStuck";

test("a new chat the list has not shown gets a notice once the list fails, the box is unreachable, or the wait runs out", () => {
	const waiting = { listFailed: false, unreachable: false, timedOut: false };
	expect(freshChatStuck(waiting)).toBe(false);
	expect(freshChatStuck({ ...waiting, listFailed: true })).toBe(true);
	expect(freshChatStuck({ ...waiting, unreachable: true })).toBe(true);
	expect(freshChatStuck({ ...waiting, timedOut: true })).toBe(true);
});
