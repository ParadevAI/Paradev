import { expect, test } from "bun:test";
import { sessionPending } from "./sessionPending";

const unlisted = {
	cloud: true,
	storedChatsKnown: false,
	sessionId: "c1",
	listed: false,
};

test("an unlisted cloud session is pending while the API's chats are unknown", () => {
	expect(sessionPending(unlisted)).toBe(true);
});

test("it is settled once the API answers", () => {
	expect(sessionPending({ ...unlisted, storedChatsKnown: true })).toBe(false);
});

test("a session the box lists is settled", () => {
	expect(sessionPending({ ...unlisted, listed: true })).toBe(false);
});

test("a computer's session is never pending on the API", () => {
	expect(sessionPending({ ...unlisted, cloud: false })).toBe(false);
});
