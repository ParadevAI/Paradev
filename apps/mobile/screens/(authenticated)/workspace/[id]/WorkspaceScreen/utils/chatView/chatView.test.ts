import { expect, test } from "bun:test";
import { chatView } from "./chatView";

const pending = {
	chatOpen: true,
	hostKnown: false,
	cloud: true,
	resolving: true,
	unreachable: false,
	wakeFailed: false,
	storedItems: 3,
};

test("stored rows show in the live view while the box's address is pending, and it stays when the address comes", () => {
	expect(chatView(pending)).toBe("live");
	expect(chatView({ ...pending, hostKnown: true, resolving: false })).toBe(
		"live",
	);
});

test("with no stored rows a pending address keeps the wait state", () => {
	expect(chatView({ ...pending, storedItems: 0 })).toBeNull();
});

test("a failed address shows the stored view, also with no stored rows", () => {
	expect(chatView({ ...pending, unreachable: true, storedItems: 0 })).toBe(
		"stored",
	);
});

test("a failed wake keeps the stored rows, and takes the screen when there are none", () => {
	const refused = { ...pending, wakeFailed: true };
	expect(chatView(refused)).toBe("live");
	expect(chatView({ ...refused, hostKnown: true })).toBe("live");
	expect(chatView({ ...refused, unreachable: true })).toBe("stored");
	expect(chatView({ ...refused, hostKnown: true, storedItems: 0 })).toBeNull();
});

test("a box that failed to start or was archived keeps its own view", () => {
	expect(chatView({ ...pending, resolving: false })).toBeNull();
});

test("a launch view, a host that needs an update and a terminal are not an open chat", () => {
	expect(chatView({ ...pending, chatOpen: false })).toBeNull();
});

test("a chat on a user's own machine waits for its host", () => {
	expect(chatView({ ...pending, cloud: false })).toBeNull();
});
