import { expect, test } from "bun:test";
import { storedChatLayer, storedShownFor } from "./storedChatLayer";

const handOver = {
	stored: false,
	live: true,
	storedShownFor: "c1",
	liveDrawnFor: null,
	sessionId: "c1",
};

test("a stored chat is drawn while it is the chat shown", () => {
	expect(storedChatLayer({ ...handOver, stored: true, live: false })).toBe(
		true,
	);
});

test("the stored chat stays over the live chat until the live chat is drawn", () => {
	expect(storedChatLayer(handOver)).toBe(true);
});

test("the stored chat goes once the live chat is drawn", () => {
	expect(storedChatLayer({ ...handOver, liveDrawnFor: "c1" })).toBe(false);
});

test("a live chat opened without a stored chat first gets no stored layer", () => {
	expect(storedChatLayer({ ...handOver, storedShownFor: null })).toBe(false);
});

test("back to a chat drawn live before, there is no stored layer", () => {
	const afterA = storedShownFor({
		stored: true,
		sessionId: "a",
		previous: null,
	});
	const afterB = storedShownFor({
		stored: false,
		sessionId: "b",
		previous: afterA,
	});
	const backToA = storedShownFor({
		stored: false,
		sessionId: "a",
		previous: afterB,
	});
	expect(
		storedChatLayer({ ...handOver, sessionId: "a", storedShownFor: backToA }),
	).toBe(false);
});
