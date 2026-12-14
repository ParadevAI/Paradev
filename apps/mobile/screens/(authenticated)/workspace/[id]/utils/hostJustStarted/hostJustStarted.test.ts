import { expect, test } from "bun:test";
import { hostJustStarted, hostStartedAt } from "./hostJustStarted";

test("a host's start time is its answer time less its uptime", () => {
	expect(hostStartedAt(3, 10_000)).toBe(7_000);
	expect(hostStartedAt(undefined, 10_000)).toBeNull();
});

test("a host that started inside the window just started, whatever the workspace status says", () => {
	expect(hostJustStarted(7_000, 10_000, 10_000)).toBe(true);
});

test("a host that has run longer than the window, or has not answered, did not", () => {
	expect(hostJustStarted(0, 10_000, 10_000)).toBe(false);
	expect(hostJustStarted(null, 10_000, 10_000)).toBe(false);
});
