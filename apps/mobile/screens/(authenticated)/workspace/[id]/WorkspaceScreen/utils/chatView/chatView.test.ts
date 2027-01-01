import { expect, test } from "bun:test";
import { chatView } from "./chatView";

const pending = {
	chatOpen: true,
	hostKnown: false,
	cloud: true,
	boxEnded: false,
	unreachable: false,
	wakeFailed: false,
	storedRows: "some",
} as const;

test("stored rows show while the box's address is pending, and the live chat takes over when it comes", () => {
	expect(chatView(pending)).toBe("stored");
	expect(chatView({ ...pending, hostKnown: true })).toBe("live");
});

test("with no stored rows a pending address keeps the wait state", () => {
	expect(chatView({ ...pending, storedRows: "none" })).toBeNull();
	expect(chatView({ ...pending, storedRows: "loading" })).toBeNull();
});

test("a failed address shows the stored view, also with no stored rows", () => {
	const failed = { ...pending, unreachable: true };
	expect(chatView(failed)).toBe("stored");
	expect(chatView({ ...failed, storedRows: "none" })).toBe("stored");
});

test("a failed wake keeps the stored rows, with and without an address", () => {
	const refused = { ...pending, wakeFailed: true };
	expect(chatView(refused)).toBe("stored");
	expect(chatView({ ...refused, hostKnown: true })).toBe("stored");
	expect(chatView({ ...refused, hostKnown: true, storedRows: "loading" })).toBe(
		"stored",
	);
});

test("a failed wake takes the screen when there are no stored rows or no chat is open", () => {
	const refused = { ...pending, hostKnown: true, wakeFailed: true };
	expect(chatView({ ...refused, storedRows: "none" })).toBeNull();
	expect(
		chatView({
			...refused,
			hostKnown: false,
			unreachable: true,
			storedRows: "none",
		}),
	).toBeNull();
	expect(chatView({ ...refused, chatOpen: false })).toBeNull();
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
