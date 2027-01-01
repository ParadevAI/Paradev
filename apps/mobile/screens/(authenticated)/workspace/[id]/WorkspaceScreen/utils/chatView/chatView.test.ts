import { expect, test } from "bun:test";
import { chatView } from "./chatView";

const pending = {
	chatOpen: true,
	hostKnown: false,
	cloud: true,
	boxEnded: false,
	unreachable: false,
	storedRows: true,
};

test("stored rows show while the box's address is pending, and the live chat takes over when it comes", () => {
	expect(chatView(pending)).toBe("stored");
	expect(chatView({ ...pending, hostKnown: true })).toBe("live");
});

test("with no stored rows a pending address keeps the wait state", () => {
	expect(chatView({ ...pending, storedRows: false })).toBeNull();
});

test("a failed address shows the stored view, also with no stored rows", () => {
	const failed = { ...pending, unreachable: true };
	expect(chatView(failed)).toBe("stored");
	expect(chatView({ ...failed, storedRows: false })).toBe("stored");
});

test("a box that failed or was archived keeps its own view", () => {
	expect(chatView({ ...pending, boxEnded: true })).toBeNull();
});

test("a terminal, a launch view and a host that needs an update are not an open chat", () => {
	expect(chatView({ ...pending, chatOpen: false })).toBeNull();
	expect(chatView({ ...pending, chatOpen: false, hostKnown: true })).toBeNull();
});

test("a chat on a person's own machine is live or waits for its host", () => {
	const own = { ...pending, cloud: false };
	expect(chatView(own)).toBeNull();
	expect(chatView({ ...own, hostKnown: true })).toBe("live");
});
