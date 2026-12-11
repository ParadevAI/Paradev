import { expect, test } from "bun:test";
import { type StoredChatInput, storedChatShown } from "./storedChatShown";

const asleep: StoredChatInput = {
	sessionId: "s",
	fits: true,
	storedLoaded: false,
	hostKnown: false,
	waking: true,
	chat: true,
	waitsOnCopy: true,
};

test.each<[string, Partial<StoredChatInput>, "chat" | "pending" | null]>([
	["a chat on a box that wakes, before its copy answers", {}, "pending"],
	["a chat whose copy answered", { storedLoaded: true }, "chat"],
	[
		"a chat whose copy never answers once the box has answered or is unreachable",
		{ waitsOnCopy: false },
		"chat",
	],
	[
		"a chat whose host answered, before its copy answers",
		{ waking: false, hostKnown: true, waitsOnCopy: false },
		"chat",
	],
	[
		"a stored copy with no host and no wake",
		{ waking: false, storedLoaded: true },
		"chat",
	],
	["a box that is not waking and has no host", { waking: false }, null],
	[
		"a terminal on a box that wakes, before its host answers",
		{ chat: false },
		"pending",
	],
	["a terminal whose host answered", { chat: false, hostKnown: true }, null],
	["a session whose kind is still loading", { chat: null }, "pending"],
	["no session", { sessionId: null }, null],
	[
		"a session the live view or a refusal owns",
		{ fits: false, storedLoaded: true },
		null,
	],
])("%s", (_, change, shown) => {
	expect(storedChatShown({ ...asleep, ...change })).toBe(shown);
});
