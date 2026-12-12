import { expect, test } from "bun:test";
import { storedChatNotice } from "./storedChatNotice";

const none = { ended: false, resume: "none" as const, unreachable: false };

test("a chat the box says was closed shows that it ended", () => {
	expect(storedChatNotice({ ...none, ended: true, unreachable: true })).toBe(
		"ended",
	);
});

test("a stopped chat offers Resume only when it can be resumed", () => {
	expect(storedChatNotice({ ...none, resume: "stopped" })).toBe("stopped");
	expect(storedChatNotice({ ...none, resume: "unresumable" })).toBe(
		"stopped-unresumable",
	);
});

test("an unreachable box shows only when the chat has no state of its own", () => {
	expect(storedChatNotice({ ...none, unreachable: true })).toBe("unreachable");
	expect(storedChatNotice(none)).toBeNull();
});
