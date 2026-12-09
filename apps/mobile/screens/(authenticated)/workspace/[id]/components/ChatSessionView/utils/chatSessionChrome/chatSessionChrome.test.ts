import { expect, test } from "bun:test";
import { chatSessionChrome } from "./chatSessionChrome";

const attaching = {
	hasPlaceholder: true,
	historyShown: false,
	sessionDead: false,
	settled: false,
	connection: "connecting" as const,
	ready: false,
};

test.each([
	["first attach in progress", {}, true, null],
	[
		"first attach failed",
		{ settled: true, connection: "closed" as const, ready: true },
		true,
		"reconnecting",
	],
	["session dead", { sessionDead: true }, false, "ended"],
	["history arrived", { historyShown: true }, false, null],
])("%s", (_, change, showPlaceholder, banner) => {
	expect(chatSessionChrome({ ...attaching, ...change })).toEqual({
		showPlaceholder,
		banner,
	});
});
