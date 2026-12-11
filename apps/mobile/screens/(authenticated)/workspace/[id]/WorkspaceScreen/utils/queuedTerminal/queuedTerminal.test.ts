import { expect, test } from "bun:test";
import { queuedTerminal } from "./queuedTerminal";

const ready = { terminalId: "t1", isChat: false, queued: true, held: false };

test("a terminal with queued prompts gets them", () => {
	expect(queuedTerminal(ready)).toBe("t1");
});

test("a terminal gets nothing while sends are held", () => {
	expect(queuedTerminal({ ...ready, held: true })).toBeNull();
});

test("a chat does not take the terminal path", () => {
	expect(queuedTerminal({ ...ready, isChat: true })).toBeNull();
});

test("a terminal with nothing queued gets nothing", () => {
	expect(queuedTerminal({ ...ready, queued: false })).toBeNull();
});
