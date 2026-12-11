import { expect, test } from "bun:test";
import { endedChat } from "./endedChat";

const gone = {
	cloud: true,
	sessionsUnknown: false,
	sessionId: "c1",
	listed: false,
	stored: true,
	starting: false,
};

test("a stored chat the box does not list has ended", () => {
	expect(endedChat(gone)).toBe(true);
});

test("a chat the box lists has not ended", () => {
	expect(endedChat({ ...gone, listed: true })).toBe(false);
});

test("nothing has ended while the box's list is unknown", () => {
	expect(endedChat({ ...gone, sessionsUnknown: true })).toBe(false);
});

test("a chat that is still starting has not ended", () => {
	expect(endedChat({ ...gone, starting: true })).toBe(false);
});

test("a session the API does not keep has not ended", () => {
	expect(endedChat({ ...gone, stored: false })).toBe(false);
});
