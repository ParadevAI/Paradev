import { expect, test } from "bun:test";
import { type StoredChatInput, storedChatShown } from "./storedChatShown";

const asleep: StoredChatInput = {
	sessionId: "s",
	fits: true,
	storedLoaded: false,
	hostKnown: false,
	waking: true,
	chat: true,
};

test.each<[string, Partial<StoredChatInput>, boolean]>([
	["a chat on a box that wakes, before its host answers", {}, true],
	[
		"a chat whose host answered, before its sessions list",
		{ waking: false, hostKnown: true },
		true,
	],
	[
		"a stored copy with no host and no wake",
		{ waking: false, storedLoaded: true },
		true,
	],
	["a box that is not waking and has no host", { waking: false }, false],
	["a session not known to be a chat", { chat: false }, false],
	["no session", { sessionId: null }, false],
	[
		"a session the live view or a refusal owns",
		{ fits: false, storedLoaded: true },
		false,
	],
])("%s", (_, change, shown) => {
	expect(storedChatShown({ ...asleep, ...change })).toBe(shown);
});
