import { describe, expect, test } from "bun:test";
import {
	ACCESS_RETRY_MS,
	accessRefetchInterval,
	createFailureStreak,
	MAX_ERROR_RETRY_MS,
	shownWakeError,
	wakeRefetchInterval,
} from "./wake";

const NOW = 1_000_000;
const error = { data: { code: "INTERNAL_SERVER_ERROR" } };

describe("accessRefetchInterval", () => {
	test("retries soon before the first ticket arrives", () => {
		expect(accessRefetchInterval({}, NOW)).toBe(ACCESS_RETRY_MS);
	});

	test("re-mints at 80% of a ticket's remaining life", () => {
		const expiresAt = NOW + 60 * 60 * 1000;
		expect(accessRefetchInterval({ data: { expiresAt } }, NOW)).toBe(
			48 * 60 * 1000,
		);
	});

	test.each([
		"FORBIDDEN",
		"INTERNAL_SERVER_ERROR",
		"TIMEOUT",
	])("a %s retries soon, then backs off to the cap", (code) => {
		const after = (consecutiveFailures: number) =>
			accessRefetchInterval(
				{ error: { data: { code } }, consecutiveFailures },
				NOW,
			);
		expect(after(1)).toBe(ACCESS_RETRY_MS);
		expect(after(3)).toBe(4 * ACCESS_RETRY_MS);
		expect(after(50)).toBe(MAX_ERROR_RETRY_MS);
	});
});

describe("wakeRefetchInterval", () => {
	test("a successful wake keeps its normal keepalive interval", () => {
		expect(wakeRefetchInterval({}, 10 * 60_000)).toBe(10 * 60_000);
	});

	test("a timed-out wake retries promptly with bounded backoff", () => {
		const after = (consecutiveFailures: number) =>
			wakeRefetchInterval(
				{ error: { data: { code: "TIMEOUT" } }, consecutiveFailures },
				10 * 60_000,
			);
		expect(after(1)).toBe(ACCESS_RETRY_MS);
		expect(after(3)).toBe(4 * ACCESS_RETRY_MS);
		expect(after(50)).toBe(MAX_ERROR_RETRY_MS);
	});
});

describe("createFailureStreak", () => {
	test("counts only the failures since the last success", () => {
		const streak = createFailureStreak();
		expect(streak("a", { status: "success", errorUpdateCount: 0 })).toBe(0);
		expect(streak("a", { status: "error", errorUpdateCount: 1 })).toBe(1);
		expect(streak("a", { status: "error", errorUpdateCount: 2 })).toBe(2);
		expect(streak("a", { status: "success", errorUpdateCount: 2 })).toBe(0);
		expect(streak("a", { status: "error", errorUpdateCount: 3 })).toBe(1);
	});

	test("a fetch that starts with no data does not end the streak", () => {
		const streak = createFailureStreak();
		expect(streak("a", { status: "pending", errorUpdateCount: 0 })).toBe(0);
		expect(streak("a", { status: "error", errorUpdateCount: 1 })).toBe(1);
		expect(streak("a", { status: "pending", errorUpdateCount: 1 })).toBe(1);
		expect(streak("a", { status: "error", errorUpdateCount: 2 })).toBe(2);
	});

	test("a failure long after the last success still starts at 30 seconds", () => {
		const streak = createFailureStreak();
		streak("a", { status: "success", errorUpdateCount: 40 });
		const failures = streak("a", { status: "error", errorUpdateCount: 41 });
		expect(
			accessRefetchInterval({ error, consecutiveFailures: failures }, NOW),
		).toBe(ACCESS_RETRY_MS);
	});

	test("keeps each query's streak separate", () => {
		const streak = createFailureStreak();
		streak("a", { status: "success", errorUpdateCount: 0 });
		streak("b", { status: "success", errorUpdateCount: 5 });
		expect(streak("a", { status: "error", errorUpdateCount: 1 })).toBe(1);
		expect(streak("b", { status: "error", errorUpdateCount: 6 })).toBe(1);
	});
});

test("keeps the last wake error while a retry runs, and drops it once a wake settles without one", () => {
	const failed = new Error("Failed to fetch");
	expect(shownWakeError(null, failed, false)).toBe(failed);
	expect(shownWakeError(failed, null, true)).toBe(failed);
	expect(shownWakeError(failed, null, false)).toBeNull();
	expect(shownWakeError(null, null, true)).toBeNull();
});
