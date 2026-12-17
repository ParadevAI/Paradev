import { expect, test } from "bun:test";
import { queuedTerminal } from "./queuedTerminal";

const ready = { terminalId: "t1", isChat: false, queued: true };

test("a terminal with queued prompts gets them", () => {
	expect(queuedTerminal(ready)).toBe("t1");
});

test("a chat does not take the terminal path", () => {
	expect(queuedTerminal({ ...ready, isChat: true })).toBeNull();
});

test("a terminal with nothing queued gets nothing", () => {
	expect(queuedTerminal({ ...ready, queued: false })).toBeNull();
});
