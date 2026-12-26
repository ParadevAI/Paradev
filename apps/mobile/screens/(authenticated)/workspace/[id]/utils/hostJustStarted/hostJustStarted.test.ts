import { expect, test } from "bun:test";
import { hostJustStarted, hostStartedAt } from "./hostJustStarted";

const started = {
	startedAt: 7_000,
	settledStart: null,
	expectsSessions: true,
	now: 10_000,
	windowMs: 10_000,
};

test("a host's start time is its answer time less its uptime", () => {
	expect(hostStartedAt(3, 10_000)).toBe(7_000);
	expect(hostStartedAt(undefined, 10_000)).toBeNull();
});

test("a host that started inside the window just started, whatever the workspace status says", () => {
	expect(hostJustStarted(started)).toBe(true);
});

test("a host that has run longer than the window, or has not answered, did not", () => {
	expect(hostJustStarted({ ...started, startedAt: 0 })).toBe(false);
	expect(hostJustStarted({ ...started, startedAt: null })).toBe(false);
});

test("a new workspace with no sessions to wait for does not settle", () => {
	expect(hostJustStarted({ ...started, expectsSessions: false })).toBe(false);
});

test("a later answer of the same start counts once, a new start counts again", () => {
	expect(hostJustStarted({ ...started, settledStart: 7_400 })).toBe(false);
	expect(hostJustStarted({ ...started, settledStart: 1_000 })).toBe(true);
});
