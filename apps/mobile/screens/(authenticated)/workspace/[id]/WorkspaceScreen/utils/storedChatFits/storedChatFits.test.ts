import { expect, test } from "bun:test";
import { storedChatFits } from "./storedChatFits";

const waking = {
	sessionsUnknown: true,
	liveChat: false,
	hostKnown: false,
	incompatible: false,
};

test("a cached live chat with no host yet shows its stored copy", () => {
	expect(storedChatFits({ ...waking, liveChat: true })).toBe(true);
});

test("a live chat with a host shows its live view instead", () => {
	expect(storedChatFits({ ...waking, liveChat: true, hostKnown: true })).toBe(
		false,
	);
});

test("a listed session does not show the stored copy", () => {
	expect(storedChatFits({ ...waking, sessionsUnknown: false })).toBe(false);
});

test("an incompatible host does not show the stored copy", () => {
	expect(storedChatFits({ ...waking, incompatible: true })).toBe(false);
});
