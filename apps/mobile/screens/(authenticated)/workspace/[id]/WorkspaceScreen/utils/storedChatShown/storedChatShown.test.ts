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

test.each<[string, Partial<StoredChatInput>, "chat" | "pending" | null]>([
	["a chat on a box that wakes, before its copy answers", {}, "chat"],
	["a chat whose copy answered", { storedLoaded: true }, "chat"],
	[
		"a chat on an unreachable box, before its copy answers",
		{ waking: false },
		"chat",
	],
	[
		"a chat whose host answered, before its copy answers",
		{ waking: false, hostKnown: true },
		"chat",
	],
	["a session whose kind is still loading", { chat: null }, "pending"],
	[
		"a terminal on a box that wakes, before its host answers",
		{ chat: false },
		"pending",
	],
	["a terminal whose host answered", { chat: false, hostKnown: true }, null],
	[
		"a session of unknown kind on a box that is not waking and has no host",
		{ chat: null, waking: false },
		null,
	],
	["no session", { sessionId: null }, null],
	[
		"a session the live view or a refusal owns",
		{ fits: false, storedLoaded: true },
		null,
	],
])("%s", (_, change, shown) => {
	expect(storedChatShown({ ...asleep, ...change })).toBe(shown);
});
