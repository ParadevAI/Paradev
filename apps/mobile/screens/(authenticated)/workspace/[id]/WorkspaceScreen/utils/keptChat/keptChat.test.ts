import { expect, test } from "bun:test";
import { keptChat } from "./keptChat";

const chat = { sessionId: "s1" };

test("keeps the last chat while its host is offline or its sessions are unknown", () => {
	expect(
		keptChat({
			live: null,
			last: chat,
			activeSessionId: "s1",
			sessionGone: false,
		}),
	).toBe(chat);
});

test("drops the last chat when the user picks another session or the host no longer has it", () => {
	expect(
		keptChat({
			live: null,
			last: chat,
			activeSessionId: "s2",
			sessionGone: false,
		}),
	).toBeNull();
	expect(
		keptChat({
			live: null,
			last: chat,
			activeSessionId: "s1",
			sessionGone: true,
		}),
	).toBeNull();
});

test("a live chat wins over the kept one", () => {
	const live = { sessionId: "s2" };
	expect(
		keptChat({ live, last: chat, activeSessionId: "s2", sessionGone: false }),
	).toBe(live);
});
