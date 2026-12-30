import { expect, test } from "bun:test";
import type { StoredLaunch } from "@/screens/(authenticated)/stores/lastSessionTabStore";
import {
	CHAT_START_LIMIT_MS,
	chatStart,
	releaseChatStart,
	runningLaunch,
	startChat,
	startOutlived,
} from "./chatStarts";

const immediate = (callback: () => void, delayMs: number) => {
	if (delayMs < 15_000) queueMicrotask(callback);
	return () => {};
};

test("a launch has its pending start before the host answers", async () => {
	let answer = (_sessionId: string) => {};
	const started = startChat(
		"terminal-1",
		() =>
			new Promise<string>((resolve) => {
				answer = resolve;
			}),
	);
	expect(chatStart("terminal-1")).toBe(started);
	answer("session-1");
	expect(await started).toBe("session-1");
	releaseChatStart("terminal-1");
});

test("an asleep box is asked again until it answers", async () => {
	let calls = 0;
	const started = startChat(
		"terminal-2",
		async () => {
			calls += 1;
			if (calls < 3) throw new Error("410 Gone");
			return "session-2";
		},
		{ wait: immediate },
	);
	expect(await started).toBe("session-2");
	expect(calls).toBe(3);
	releaseChatStart("terminal-2");
});

test("a box that never answers is given up after the limit", async () => {
	let clock = 0;
	let calls = 0;
	const started = startChat(
		"terminal-3",
		async () => {
			calls += 1;
			throw new Error("410 Gone");
		},
		{
			wait: (callback, delayMs) => {
				if (delayMs < 15_000) {
					clock += delayMs;
					queueMicrotask(callback);
				}
				return () => {};
			},
			now: () => clock,
		},
	);
	await expect(started).rejects.toThrow("410 Gone");
	expect(clock).toBeGreaterThanOrEqual(CHAT_START_LIMIT_MS);
	expect(clock).toBeLessThan(CHAT_START_LIMIT_MS + 10_000);
	expect(calls).toBeGreaterThan(1);
	releaseChatStart("terminal-3");
});

test("a start its screen leaves keeps running, and is forgotten once it settles", async () => {
	let answer = (_sessionId: string) => {};
	const started = startChat(
		"terminal-4",
		() =>
			new Promise<string>((resolve) => {
				answer = resolve;
			}),
	);
	releaseChatStart("terminal-4");
	expect(chatStart("terminal-4")).toBe(started);
	answer("session-4");
	expect(await started).toBe("session-4");
	releaseChatStart("terminal-4");
	expect(chatStart("terminal-4")).toBeNull();
});

test("a launch left mid-start fails on reopen once its limit has passed since the first tap", () => {
	expect(startOutlived(1_000, 1_000 + CHAT_START_LIMIT_MS - 1)).toBe(false);
	expect(startOutlived(1_000, 1_000 + CHAT_START_LIMIT_MS)).toBe(true);
});

test("a launch that answers before its screen saves the tab is no longer running", async () => {
	const launch = { launchId: "terminal-5" } as StoredLaunch;
	let answer = (_sessionId: string) => {};
	const started = startChat(
		"terminal-5",
		() =>
			new Promise<string>((resolve) => {
				answer = resolve;
			}),
		{ launch },
	);
	expect(runningLaunch("terminal-5")).toBe(launch);
	answer("session-5");
	await started;
	expect(runningLaunch("terminal-5")).toBeNull();
	releaseChatStart("terminal-5");
});
