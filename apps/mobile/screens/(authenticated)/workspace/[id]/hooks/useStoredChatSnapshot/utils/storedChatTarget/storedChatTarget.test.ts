import { expect, test } from "bun:test";
import { storedChatTarget } from "./storedChatTarget";

test("a known chat stays a chat while the sync switch is loading, failed or off", () => {
	expect(
		storedChatTarget({
			sessionId: "c1",
			knownChat: true,
			syncing: false,
			listedChats: undefined,
		}),
	).toEqual({ storedId: null, isChat: true });
});

test("a known chat is loaded once sync is on", () => {
	expect(
		storedChatTarget({
			sessionId: "c1",
			knownChat: true,
			syncing: true,
			listedChats: undefined,
		}),
	).toEqual({ storedId: "c1", isChat: true });
});

test("a session of unknown kind is a chat only when the API lists it", () => {
	expect(
		storedChatTarget({
			sessionId: "t1",
			knownChat: false,
			syncing: true,
			listedChats: [{ id: "c1" }],
		}),
	).toEqual({ storedId: null, isChat: false });
});

test("with no session, the newest listed chat is taken", () => {
	expect(
		storedChatTarget({
			sessionId: null,
			knownChat: false,
			syncing: true,
			listedChats: [{ id: "c2" }, { id: "c1" }],
		}),
	).toEqual({ storedId: "c2", isChat: true });
});
