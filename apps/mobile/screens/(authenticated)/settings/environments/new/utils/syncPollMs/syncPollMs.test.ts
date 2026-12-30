import { expect, test } from "bun:test";
import { awaitSync, isFirstSyncRunning, syncPollMs } from "./syncPollMs";

const now = 10 * 60 * 60_000;
const createdAt = new Date(0);
const first = { id: "a", createdAt, lastSyncedAt: new Date(1_000) };
const second = { id: "b", createdAt, lastSyncedAt: new Date(2_000) };

test("asks through a first sync, and gives up on one that failed", () => {
	const installed = { id: "b", lastSyncedAt: null };
	const running = { ...installed, createdAt: new Date(now - 60_000) };
	const failed = { ...installed, createdAt };
	expect(syncPollMs([], null, now)).toBe(false);
	expect(syncPollMs([first], null, now)).toBe(false);
	expect(syncPollMs([first, running], null, now)).toBe(3_000);
	expect(syncPollMs([first, failed], null, now)).toBe(false);
	expect(isFirstSyncRunning(running, now)).toBe(true);
	expect(isFirstSyncRunning(failed, now)).toBe(false);
});

test("asks after a change on GitHub until every account has synced again", () => {
	const awaited = awaitSync([first, second], now);
	const firstAgain = { ...first, lastSyncedAt: new Date(now + 1) };
	const secondAgain = { ...second, lastSyncedAt: new Date(now + 2) };
	expect(syncPollMs([first, second], awaited, now)).toBe(3_000);
	expect(syncPollMs([firstAgain, second], awaited, now)).toBe(3_000);
	expect(syncPollMs([firstAgain, secondAgain], awaited, now)).toBe(false);
});

test("stops asking for a sync that never finishes", () => {
	const awaited = awaitSync([first], now);
	expect(syncPollMs([first], awaited, awaited.until)).toBe(false);
});
