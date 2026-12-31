import { expect, test } from "bun:test";
import { chatSessionChrome } from "./chatSessionChrome";

const attaching = {
	hasPlaceholder: true,
	historyShown: false,
	sessionStatus: undefined,
	settled: false,
	connection: "connecting" as const,
	sandbox: false,
};

test.each([
	["first attach in progress", {}, "waiting", null],
	[
		"first attach failed",
		{ settled: true, connection: "closed" as const },
		"waiting",
		"reconnecting",
	],
	["agent running", { sessionStatus: "running" as const }, "waiting", null],
	[
		"idle before the prompt lands",
		{ sessionStatus: "idle" as const },
		"waiting",
		null,
	],
	["open with no session", { connection: "open" as const }, "lost", null],
	["agent not loaded", { sessionStatus: "not_loaded" as const }, "lost", null],
	["dead while empty", { sessionStatus: "dead" as const }, "lost", "ended"],
	["history arrived", { historyShown: true }, "done", null],
	["no launch", { hasPlaceholder: false }, null, null],
	[
		"cloud box not reached yet",
		{ settled: true, connection: "closed" as const, sandbox: true },
		"waiting",
		null,
	],
])("%s", (_, change, launch, banner) => {
	expect(chatSessionChrome({ ...attaching, ...change })).toMatchObject({
		launch,
		banner,
	});
});

test.each([
	["open", { connection: "open" as const }, true],
	["first attach", { connection: "connecting" as const }, false],
	["dropped", { connection: "closed" as const }, false],
	[
		"open behind a launch placeholder",
		{ connection: "open" as const, hasPlaceholder: true, historyShown: false },
		false,
	],
])("the turn clock runs only on a live copy: %s", (_, change, clockRuns) => {
	const running = {
		...attaching,
		hasPlaceholder: false,
		historyShown: true,
		sessionStatus: "running" as const,
		settled: true,
	};
	expect(chatSessionChrome({ ...running, ...change }).clockRuns).toBe(
		clockRuns,
	);
});
