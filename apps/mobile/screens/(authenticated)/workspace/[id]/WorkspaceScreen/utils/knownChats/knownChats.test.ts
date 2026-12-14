import { expect, test } from "bun:test";
import { knownChats } from "./knownChats";

const stored = new Set(["c1"]);

test("a remembered chat the API no longer lists is still a known chat", () => {
	expect(
		knownChats({
			storedChats: stored,
			rememberedTerminalId: "old",
			rememberedKind: "chat",
			replacements: {},
		}),
	).toEqual(new Set(["c1", "old"]));
});

test("a remembered terminal is not a chat", () => {
	expect(
		knownChats({
			storedChats: stored,
			rememberedTerminalId: "t1",
			rememberedKind: "terminal",
			replacements: {},
		}),
	).toBe(stored);
});

test("chats stay unknown until the API answers", () => {
	expect(
		knownChats({
			storedChats: null,
			rememberedTerminalId: "old",
			rememberedKind: "chat",
			replacements: {},
		}),
	).toBeNull();
});

test("a chat that replaced another is known before the box lists it", () => {
	expect(
		knownChats({
			storedChats: stored,
			rememberedTerminalId: undefined,
			rememberedKind: undefined,
			replacements: { new: "c1", c1: "c1" },
		}),
	).toEqual(new Set(["c1", "new"]));
});
