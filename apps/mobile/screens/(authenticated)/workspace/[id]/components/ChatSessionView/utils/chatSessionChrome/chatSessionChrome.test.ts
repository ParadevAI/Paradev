import { expect, test } from "bun:test";
import { chatSessionChrome } from "./chatSessionChrome";

const attaching = {
	hasPlaceholder: true,
	historyShown: false,
	sessionStatus: undefined,
	settled: false,
	connection: "connecting" as const,
};

test.each([
	["first attach in progress", {}, true, false, null],
	[
		"first attach failed",
		{ settled: true, connection: "closed" as const },
		true,
		false,
		"reconnecting",
	],
	["agent running", { sessionStatus: "running" as const }, true, false, null],
	[
		"connected and idle",
		{ sessionStatus: "idle" as const },
		false,
		false,
		null,
	],
	[
		"dead while empty",
		{ sessionStatus: "dead" as const },
		false,
		true,
		"ended",
	],
	["history arrived", { historyShown: true }, false, false, null],
])("%s", (_, change, showPlaceholder, launchLost, banner) => {
	expect(chatSessionChrome({ ...attaching, ...change })).toEqual({
		showPlaceholder,
		launchLost,
		banner,
	});
});
