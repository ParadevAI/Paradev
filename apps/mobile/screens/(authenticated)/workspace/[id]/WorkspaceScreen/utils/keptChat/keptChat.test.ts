import { expect, test } from "bun:test";
import { holdsPendingPrompts, keptChat, nextLastChat } from "./keptChat";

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

test("a kept chat that is not shown holds the pending prompts, even when its row says live", () => {
	const row = { chat: { live: true } };
	expect(holdsPendingPrompts({ shown: false, row })).toBe(true);
	expect(holdsPendingPrompts({ shown: true, row })).toBe(false);
	expect(
		holdsPendingPrompts({ shown: true, row: { chat: { live: false } } }),
	).toBe(true);
});

test("a live chat rebuilt with the same session and host keeps the stored one, so storing it does not render again", () => {
	const last = { sessionId: "s1", hostUrl: "https://h1" };
	expect(nextLastChat(last, { ...last })).toBe(last);
	const moved = { sessionId: "s1", hostUrl: "https://h2" };
	expect(nextLastChat(last, moved)).toBe(moved);
});
