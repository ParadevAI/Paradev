import { expect, test } from "bun:test";
import { storedChatNotice } from "./storedChatNotice";

const none = { ended: false, resume: "none" as const, unreachable: false };

test("a chat the box says was closed shows that it ended", () => {
	expect(storedChatNotice({ ...none, ended: true, unreachable: true })).toBe(
		"ended",
	);
});

test("a stopped chat that can be resumed offers Resume", () => {
	expect(storedChatNotice({ ...none, resume: "stopped" })).toBe("stopped");
});

test("a stopped chat that cannot be resumed does not offer Resume", () => {
	expect(storedChatNotice({ ...none, resume: "unresumable" })).toBe(
		"stopped-unresumable",
	);
});

test("an unreachable box shows when the chat has no state of its own", () => {
	expect(storedChatNotice({ ...none, unreachable: true })).toBe("unreachable");
});

test("a chat with no state on a reachable box shows no notice", () => {
	expect(storedChatNotice(none)).toBeNull();
});
