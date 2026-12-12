import { expect, test } from "bun:test";
import { newestStoredChat, storedChatTarget } from "./storedChatTarget";

test("a known chat is loaded at once, with no lookup first", () => {
	expect(
		storedChatTarget({
			sessionId: "c1",
			knownChat: true,
			asked: true,
			listedChats: undefined,
		}),
	).toEqual({ storedId: "c1", isChat: true });
});

test("nothing is loaded for a workspace that is not asked about", () => {
	expect(
		storedChatTarget({
			sessionId: "c1",
			knownChat: true,
			asked: false,
			listedChats: undefined,
		}),
	).toEqual({ storedId: null, isChat: false });
});

test("a session of unknown kind is a chat only when the API lists it", () => {
	expect(
		storedChatTarget({
			sessionId: "t1",
			knownChat: false,
			asked: true,
			listedChats: [{ id: "c1", harness: "claude" }],
		}),
	).toEqual({ storedId: null, isChat: false });
});

test("with no session, the newest listed chat is taken", () => {
	expect(
		storedChatTarget({
			sessionId: null,
			knownChat: false,
			asked: true,
			listedChats: [
				{ id: "c2", harness: "claude" },
				{ id: "c1", harness: "claude" },
			],
		}),
	).toEqual({ storedId: "c2", isChat: true });
});

test("the newest-chat pick skips a chat with no harness, as desktop does", () => {
	expect(
		storedChatTarget({
			sessionId: null,
			knownChat: false,
			asked: true,
			listedChats: [
				{ id: "c2", harness: null },
				{ id: "c1", harness: "claude" },
			],
		}),
	).toEqual({ storedId: "c1", isChat: true });
});

test("a named chat with no harness is still a chat", () => {
	expect(
		storedChatTarget({
			sessionId: "c2",
			knownChat: false,
			asked: true,
			listedChats: [{ id: "c2", harness: null }],
		}),
	).toEqual({ storedId: "c2", isChat: true });
});

test("the newest listed chat with an agent opens when no session is open", () => {
	expect(
		newestStoredChat([
			{ id: "no-agent", harness: null },
			{ id: "newest", harness: "claude" },
			{ id: "older", harness: "claude" },
		]),
	).toBe("newest");
});

test("no chat opens before the API lists the chats", () => {
	expect(newestStoredChat(undefined)).toBeNull();
});
